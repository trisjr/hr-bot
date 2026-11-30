import { describe, expect, it } from 'vitest';
import type { LocalDate, LocalTime } from '../../shared/time.js';
import { loadFixture } from './fixtures.js';
import { collectWeeklyLines, countLatest } from './weekly-counts.js';
import type { WeeklyLine } from './weekly-counts.js';

const collect = (fixture: string, year: number, week: number) => {
  const task = loadFixture(fixture);
  return collectWeeklyLines(task.id, task.markdown_description ?? '', { year, week });
};

const wl = (taskId: string, date: string, time: string, content: string, status: string): WeeklyLine => ({
  taskId,
  date: date as LocalDate,
  line: { time: time as LocalTime, category: 'Dev', content, status },
});

describe('collectWeeklyLines', () => {
  it('chỉ lấy ngày thuộc tuần', () => {
    expect(collect('synthetic-ms-w48.json', 2026, 48)).toHaveLength(6);
    expect(collect('synthetic-ms-w48.json', 2026, 49)).toEqual([]);
  });

  it('tuần giáp năm: W53 và W01', () => {
    const w53 = collect('synthetic-ms-w53.json', 2026, 53);
    expect(w53.map((l) => l.date)).toEqual(['2026-12-28', '2027-01-01']);
    expect(collect('synthetic-ms-w53.json', 2027, 1)).toEqual([]);

    const w01 = collect('synthetic-ms-w01-2026.json', 2026, 1);
    expect(w01.map((l) => l.date)).toEqual(['2025-12-29', '2026-01-01']);
    expect(collect('synthetic-ms-w01-2026.json', 2027, 1)).toEqual([]);
  });
});

describe('countLatest', () => {
  it('gộp trùng, lấy mới nhất', () => {
    expect(countLatest(collect('synthetic-ms-w48.json', 2026, 48))).toEqual({ done: 3, inProgress: 1 });
  });

  it('khóa gồm task: cùng hạng mục và nội dung ở hai task là hai việc', () => {
    const lines = [...collect('synthetic-ms-w48.json', 2026, 48), ...collect('synthetic-px-w48.json', 2026, 48)];
    expect(countLatest(lines)).toEqual({ done: 4, inProgress: 2 });
  });

  it('mới nhất theo (ngày, giờ), không theo thứ tự trong mảng', () => {
    const lines = [
      wl('1', '2026-11-24', '10:00', 'X', 'In Progress'),
      wl('1', '2026-11-25', '09:00', 'X', 'Done'),
      wl('1', '2026-11-23', '09:00', 'X', 'In Progress'),
    ];
    expect(countLatest(lines)).toEqual({ done: 1, inProgress: 0 });
    expect(countLatest([...lines].reverse())).toEqual({ done: 1, inProgress: 0 });
  });

  it('cùng ngày và giờ thì dòng đứng sau thắng', () => {
    expect(countLatest([wl('1', '2026-11-23', '09:00', 'X', 'In Progress'), wl('1', '2026-11-23', '09:00', 'X', 'Done')])).toEqual({
      done: 1,
      inProgress: 0,
    });
    expect(countLatest([wl('1', '2026-11-23', '09:00', 'X', 'Done'), wl('1', '2026-11-23', '09:00', 'X', 'In Progress')])).toEqual({
      done: 0,
      inProgress: 1,
    });
  });

  it('so sánh trạng thái không phân biệt hoa thường', () => {
    const lines = [
      wl('1', '2026-11-23', '09:00', 'A', 'done'),
      wl('1', '2026-11-23', '09:01', 'B', 'DONE'),
      wl('1', '2026-11-23', '09:02', 'C', 'in  progress'),
      wl('1', '2026-11-23', '09:03', 'D', 'Blocked'),
      wl('1', '2026-11-23', '09:04', 'E', 'Review'),
    ];
    expect(countLatest(lines)).toEqual({ done: 2, inProgress: 1 });
  });

  it('dòng thiếu status không ghi đè trạng thái đã biết; khóa chỉ có dòng không status thì không đếm', () => {
    expect(countLatest([wl('1', '2026-11-23', '09:00', 'X', 'Done'), wl('1', '2026-11-24', '09:00', 'X', '')])).toEqual({
      done: 1,
      inProgress: 0,
    });
    expect(countLatest([wl('1', '2026-11-23', '09:00', 'Y', '')])).toEqual({ done: 0, inProgress: 0 });
  });

  it('khoảng trắng thừa trong hạng mục và nội dung không tách khóa', () => {
    const lines = [wl('1', '2026-11-23', '09:00', 'Login  form', 'In Progress'), wl('1', '2026-11-24', '09:00', 'Login form ', 'Done')];
    expect(countLatest(lines)).toEqual({ done: 1, inProgress: 0 });
  });

  it('rỗng → 0', () => {
    expect(countLatest([])).toEqual({ done: 0, inProgress: 0 });
  });
});
