import { expect, test } from 'vitest';
import { formatPercent } from '../format.js';
import { makeEmployee, makeFact } from '../testing/fixtures.js';
import { rateFacts } from '../testing/rate-facts.js';
import { attendanceRate } from './rates.js';
import { rankUnits } from './ranking.js';
import { complianceTrend, weekHasData } from './trend.js';

test('weekHasData: tuần chỉ có ngày trước go-live là false', () => {
  const before = [makeFact({ shifts: [{ status: null, cell: '—' }, { status: null, cell: '—' }] })];
  expect(weekHasData(before)).toBe(false);
  expect(weekHasData([])).toBe(false);
  expect(weekHasData([...before, makeFact()])).toBe(true);
});

test('complianceTrend: tuần trước chưa có dữ liệu trả null', () => {
  const prev = [makeFact({ shifts: [{ status: null, cell: '—' }, { status: null, cell: '—' }] })];
  expect(complianceTrend(rateFacts('Mountain', 10, 10, 10), prev)).toBeNull();
  expect(complianceTrend(rateFacts('Mountain', 10, 10, 10), [])).toBeNull();
});

test('complianceTrend: chênh 0.4 điểm là Ổn định, 0.5 điểm là Cải thiện, -0.5 điểm là Đi xuống', () => {
  // 1000 lượt In: 950 đúng giờ là 95.0%, 946 là 94.6%, 945 là 94.5%.
  const week = (onTime: number) => rateFacts('Mountain', 1000, 1000, onTime);
  expect(complianceTrend(week(950), week(946))).toBe('Ổn định');
  expect(complianceTrend(week(950), week(945))).toBe('Cải thiện');
  expect(complianceTrend(week(945), week(950))).toBe('Đi xuống');
  expect(complianceTrend(week(950), week(950))).toBe('Ổn định');
});

const unit = (name: string, id: string, clickUp: string | null = null) =>
  makeEmployee({ personnelId: id, unit: name, clickUpUserId: clickUp });

test('rankUnits: xếp theo Attendance rồi On-time, đồng hạng cùng số hạng', () => {
  const employees = [
    unit('Ocean', 'U1'),
    unit('Mountain', 'U2'),
    unit('Pixel', 'U3'),
    unit('Moon', 'U4'),
  ];
  const facts = [
    ...rateFacts('Ocean', 20, 18, 16),
    ...rateFacts('Mountain', 20, 20, 19),
    ...rateFacts('Pixel', 20, 19, 18),
    ...rateFacts('Moon', 20, 19, 18),
  ];
  const ranking = rankUnits(facts, employees, null);
  expect(ranking.map((r) => [r.unit, r.rank])).toEqual([
    ['Mountain', 1],
    ['Moon', 2],
    ['Pixel', 2],
    ['Ocean', 4],
  ]);
  expect(formatPercent(ranking[0]!.onTime.value)).toBe('95.0%');
});

test('rankUnits: Attendance bằng nhau thì xét On-time', () => {
  const employees = [unit('A', 'U1'), unit('B', 'U2')];
  const facts = [...rateFacts('A', 20, 18, 10), ...rateFacts('B', 20, 18, 19)];
  expect(rankUnits(facts, employees, null).map((r) => [r.unit, r.rank])).toEqual([
    ['B', 1],
    ['A', 2],
  ]);
});

test('rankUnits: người không có Unit vào tỷ lệ toàn công ty nhưng không vào xếp hạng Unit', () => {
  const employees = [unit('Mountain', 'U1')];
  const noUnit = rateFacts(null, 10, 5, 5, 'admin');
  const facts = [...rateFacts('Mountain', 10, 10, 10), ...noUnit];
  const ranking = rankUnits(facts, employees, null);
  expect(ranking.map((r) => r.unit)).toEqual(['Mountain']);
  expect(ranking[0]!.attendance.denominator).toBe(10);
  expect(attendanceRate(facts).denominator).toBe(20);
});

test('rankUnits: Unit có mẫu số 0 xuống cuối và hiện —', () => {
  const employees = [unit('Pixel', 'U1'), unit('Mountain', 'U2')];
  const ranking = rankUnits(rateFacts('Mountain', 10, 3, 3), employees, null);
  expect(ranking.map((r) => r.unit)).toEqual(['Mountain', 'Pixel']);
  expect(ranking[1]!.attendance.value).toBeNull();
  expect(formatPercent(ranking[1]!.attendance.value)).toBe('—');
});

test('rankUnits: số task cộng theo Unit, taskCounts null cho null', () => {
  const employees = [
    unit('Mountain', 'U1', 'cu-1'),
    unit('Mountain', 'U2', 'cu-2'),
    unit('Ocean', 'U3', 'cu-3'),
    unit('Ocean', 'U4', null),
  ];
  const facts = [...rateFacts('Mountain', 10, 10, 10), ...rateFacts('Ocean', 10, 5, 5)];
  const counts = { 'cu-1': { done: 5, inProgress: 1 }, 'cu-2': { done: 3, inProgress: 2 }, 'cu-3': { done: 7, inProgress: 0 } };
  const withTasks = rankUnits(facts, employees, counts);
  expect(withTasks.map((r) => [r.unit, r.tasksDone, r.tasksInProgress])).toEqual([
    ['Mountain', 8, 3],
    ['Ocean', 7, 0],
  ]);
  // Task chỉ hiển thị: đổi số task không đổi thứ hạng.
  const swapped = rankUnits(facts, employees, { 'cu-1': { done: 0, inProgress: 0 }, 'cu-3': { done: 99, inProgress: 0 } });
  expect(swapped.map((r) => r.unit)).toEqual(['Mountain', 'Ocean']);
  const unavailable = rankUnits(facts, employees, null);
  expect(unavailable.every((r) => r.tasksDone === null && r.tasksInProgress === null)).toBe(true);
});
