import { expect, test } from 'vitest';
import { ctxAt, PEOPLE } from '../testing/fixtures.js';
import { LABELS } from '../labels.js';
import { weekDataset, weeklyInput } from '../testing/week.js';
import { adminWeeklyData, renderAdminWeekly } from './admin.js';
import { headWeeklyData, renderHeadWeekly } from './head.js';

const id = (p: keyof typeof PEOPLE) => PEOPLE[p].personnelId;

test('adminWeekly: Σ phút thiếu hụt, lượt muộn và về sớm toàn công ty', () => {
  const data = adminWeeklyData(weeklyInput());
  expect(data.shortfallMinutes).toBe(75);
  expect(data.late).toBe(2);
  expect(data.early).toBe(2);
});

test('adminWeekly: Repeat Violator có tên, đếm theo sự kiện', () => {
  const data = adminWeeklyData(weeklyInput());
  const chi = data.repeatViolators.find((v) => v.personnelId === id('chi'));
  expect(chi).toMatchObject({ fullName: PEOPLE.chi.fullName, count: 2 });
  expect(data.repeatViolators.map((v) => v.personnelId).sort()).toEqual([id('chi'), id('dung')].sort());
  expect(JSON.stringify(renderAdminWeekly(data))).toContain(PEOPLE.chi.fullName);
});

test('adminWeekly: số ngày nghỉ theo loại bằng số ca nhân 0.5', () => {
  const data = adminWeeklyData(weeklyInput());
  expect(data.leaves).toEqual({ P: 0.5, 'Ô': 0, KL: 0 });
});

test('adminWeekly: biến động nhân sự gồm vào làm, nghỉ việc, chuyển Unit', () => {
  const data = adminWeeklyData(weeklyInput({ dataset: weekDataset({ transfer: true }) }));
  expect(data.changes.joined.map((p) => p.fullName)).toEqual(['Lê Vân Nhi']);
  expect(data.changes.left.map((p) => p.fullName)).toEqual(['Bùi Tiến Dũng']);
  expect(data.changes.transferred.map((t) => [t.person.personnelId, t.from, t.to])).toEqual([
    [id('dung'), 'Mountain', 'Ocean'],
  ]);
});

test('adminWeekly: ca thiếu dữ liệu và giải trình theo tuần', () => {
  const data = adminWeeklyData(weeklyInput());
  expect(data.missingShifts).toBe(1);
  expect(data.missing[0]).toMatchObject({ personnelId: id('an'), shift: 'Sáng', kind: 'MISSING_DATA' });
  expect(data.audit).toEqual({ approved: 1, rejected: 1, pending: 2 });
  expect(data.backlog.map((b) => b.request.personnelId).sort()).toEqual([id('chi'), id('dung')].sort());
});

test('adminWeekly: chấm hộ đếm theo recordId, kèm người thực hiện', () => {
  const data = adminWeeklyData(weeklyInput());
  expect(data.adjustments.cases).toBe(3);
  expect(data.adjustments.byActor).toEqual({
    [PEOPLE.giang.fullName]: 2,
    [PEOPLE.em.fullName]: 1,
  });
});

test('adminWeekly: giữa tuần chỉ tính ngày đã tới', () => {
  // Thứ 3 18:00: chỉ còn thứ 2 và thứ 3. Lỗi về sớm thứ 4, thứ 5 chưa tới.
  const data = adminWeeklyData(weeklyInput({ ctx: ctxAt('2026-12-08T11:00:00Z') }));
  expect(data.early).toBe(0);
  expect(data.late).toBe(2);
  expect(data.shortfallMinutes).toBe(30);
});

test('adminWeekly: đủ 9 nhóm nội dung của spec 2.3.1', () => {
  const doc = renderAdminWeekly(adminWeeklyData(weeklyInput()));
  expect(doc.sections.map((s) => s.heading)).toEqual(Object.values(LABELS.adminWeekly.headings));
});

test('headWeekly: chỉ chứa Unit của Head', () => {
  const data = headWeeklyData(
    weeklyInput({ audience: { role: 'Head', unit: 'Mountain' } }),
  );
  expect(data.unit).toBe('Mountain');
  expect(data.members).toBe(4);
  expect(data.perMember.map((m) => m.person.fullName).sort()).toEqual(
    [PEOPLE.an.fullName, PEOPLE.binh.fullName, PEOPLE.chi.fullName, 'Lê Vân Nhi'].sort(),
  );
  const chi = data.perMember.find((m) => m.person.personnelId === id('chi'))!;
  expect([chi.late, chi.early]).toEqual([1, 1]);
  expect(data.leaves.P).toBe(0.5);
  expect(data.audit).toEqual({ approved: 1, rejected: 1, pending: 1 });
});

test('headWeekly: JSON không chứa tên hay mã của Unit khác', () => {
  const json = JSON.stringify(
    renderHeadWeekly(headWeeklyData(weeklyInput({ audience: { role: 'Head', unit: 'Mountain' } }))),
  );
  for (const name of [PEOPLE.dung.fullName, PEOPLE.em.fullName, 'Bùi Tiến Dũng']) {
    expect(json).not.toContain(name);
  }
  for (const code of [id('dung'), id('em'), 'TNM902']) expect(json).not.toContain(code);
  expect(json).not.toContain('Ocean');
  expect(json).toContain(PEOPLE.chi.fullName);
});

test('headWeekly: người đổi Unit chỉ có các ngày thuộc Unit này trong Repeat Violator', () => {
  const dataset = weekDataset({ transfer: true });
  const mountain = headWeeklyData(weeklyInput({ dataset, audience: { role: 'Head', unit: 'Mountain' } }));
  const ocean = headWeeklyData(weeklyInput({ dataset, audience: { role: 'Head', unit: 'Ocean' } }));
  // Khánh có 1 vi phạm ở mỗi Unit (thứ 3 ở Mountain, thứ 5 ở Ocean): không là Repeat Violator ở Unit nào.
  expect(mountain.repeatViolators.map((v) => v.personnelId)).toEqual([id('chi')]);
  expect(ocean.repeatViolators).toEqual([]);
  expect(mountain.members).toBe(5);
  expect(ocean.perMember.map((m) => m.person.personnelId)).toContain(id('dung'));
});

test('headWeekly: taskCounts null cho tasks null, và tasks cộng theo Unit', () => {
  const input = weeklyInput({ audience: { role: 'Head', unit: 'Mountain' } });
  const none = headWeeklyData(input);
  expect(none.tasks).toBeNull();
  expect(JSON.stringify(renderHeadWeekly(none))).toContain(LABELS.ceoWeekly.clickUpUnavailable);

  const counts = {
    [`cu-${id('an')}`]: { done: 3, inProgress: 0 },
    [`cu-${id('chi')}`]: { done: 2, inProgress: 1 },
    [`cu-${id('dung')}`]: { done: 9, inProgress: 4 },
  };
  const withTasks = headWeeklyData({ ...input, taskCounts: counts });
  expect(withTasks.tasks).toEqual({ done: 5, inProgress: 1 });
});

test('headWeekly: tồn đọng gồm đơn chờ Head và người vi phạm lặp lại', () => {
  const data = headWeeklyData(weeklyInput({ audience: { role: 'Head', unit: 'Ocean' } }));
  // Không đổi Unit thì Khánh có 2 vi phạm (thứ 3 và thứ 5) cùng ở Ocean.
  expect(data.actionItems).toEqual([
    LABELS.headWeekly.actionPending(PEOPLE.dung.fullName, LABELS.common.requestType.MISSING_PUNCH),
    LABELS.headWeekly.actionRepeat(PEOPLE.dung.fullName),
  ]);
});
