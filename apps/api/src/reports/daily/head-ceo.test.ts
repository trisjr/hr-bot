import { expect, test } from 'vitest';
import type { ReportAudience } from '../../shared/ports/reports.js';
import { formatPercent } from '../format.js';
import type { ReportInput } from '../input.js';
import { LABELS } from '../labels.js';
import { violationsOf } from '../metrics/violations.js';
import { buildFacts } from '../facts.js';
import { makeRequest, PEOPLE, SHIFTS, world } from '../testing/fixtures.js';
import { MATRIX_CTX, MATRIX_DATE, matrixDataset, matrixRules } from '../testing/matrix.js';
import { ceoDailyData, renderCeoDaily } from './ceo.js';
import { headDailyData, renderHeadDaily } from './head.js';

const id = (p: keyof typeof PEOPLE) => PEOPLE[p].personnelId;

function input(audience: ReportAudience, over: Partial<ReportInput> = {}): ReportInput {
  return {
    audience,
    dataset: matrixDataset(),
    ctx: MATRIX_CTX,
    rules: matrixRules(),
    shifts: SHIFTS,
    ...over,
  };
}

const head = (unit: string): ReportAudience => ({ role: 'Head', unit });

test('headDaily: chỉ chứa người Mountain', () => {
  const data = headDailyData(input(head('Mountain')), MATRIX_DATE);
  expect(data.members).toBe(3);
  expect(data.present).toBe(3);
  expect(data.checkIn.done).toBe(3);
  expect(data.late.map((l) => l.personnelId)).toEqual([id('chi')]);
  expect(data.absent.map((a) => a.person.personnelId)).toEqual([id('binh')]);
});

test('headDaily: người chưa có dữ liệu điểm danh vào mục Vắng mặt', () => {
  const dataset = matrixDataset();
  dataset.records = dataset.records.filter((r) => r.personnelId !== id('dung'));
  const data = headDailyData(input(head('Ocean'), { dataset }), MATRIX_DATE);
  // Khánh không có bản ghi: chưa check-in nên vào Vắng mặt; Yến vẫn có In chiều.
  expect(data.absent.map((a) => [a.person.personnelId, a.reason])).toEqual([
    [id('dung'), LABELS.headDaily.noPunchData],
  ]);
});

test('headDaily: JSON không chứa tên hay mã của Unit khác', () => {
  const doc = renderHeadDaily(headDailyData(input(head('Mountain')), MATRIX_DATE));
  const json = JSON.stringify(doc);
  for (const other of [PEOPLE.dung, PEOPLE.em]) {
    expect(json).not.toContain(other.fullName);
    expect(json).not.toContain(other.personnelId);
  }
  expect(json).not.toContain('Ocean');
  expect(json).toContain(PEOPLE.an.fullName);
});

test('headDaily: đơn chờ chỉ có approver là Head của Unit, không có LATE_GRACE', () => {
  const data = headDailyData(input(head('Ocean')), MATRIX_DATE);
  // Cùng Unit còn đơn LATE_GRACE của Yến nhưng approver là Admin.
  expect(data.pending.map((p) => p.request.type)).toEqual(['MISSING_PUNCH']);
  const doc = renderHeadDaily(data);
  const section = doc.sections.find((s) => s.heading === LABELS.headDaily.headings.pending);
  if (section?.kind !== 'list') throw new Error('Thiếu mục đơn chờ');
  expect(section.items.map((i) => i.approvalRequestId)).toEqual([data.pending[0]!.request.requestId]);
  expect(JSON.stringify(doc)).not.toContain(LABELS.common.requestType.LATE_GRACE);
});

test('headDaily: Unit không có thành viên hiện emptyText', () => {
  const doc = renderHeadDaily(headDailyData(input(head('Pixel')), MATRIX_DATE));
  const data = headDailyData(input(head('Pixel')), MATRIX_DATE);
  expect(data.members).toBe(0);
  const attendance = doc.sections.find((s) => s.heading === LABELS.headDaily.headings.attendance);
  expect(attendance).toMatchObject({ kind: 'list', items: [], emptyText: LABELS.headDaily.emptyText.noMembers });
});

test('headDaily: audience không phải Head thì ném lỗi rõ ràng', () => {
  expect(() => headDailyData(input({ role: 'Admin' }), MATRIX_DATE)).toThrow();
});

test('ceoDaily: 7 chỉ số đúng giá trị của ma trận', () => {
  const data = ceoDailyData(input({ role: 'CEO' }), MATRIX_DATE);
  expect(data.personnel).toBe(6);
  expect(formatPercent(data.attendance.value)).toBe('60.0%');
  expect(data.attendance.openShifts).toBe(1);
  expect(formatPercent(data.onTime.value)).toBe('75.0%');
  expect(data.absence).toEqual({ shifts: 5, people: 4 }); // Bích P, Chương Ro, Yến Ro, Thắng KL
  const facts = buildFacts({
    dataset: matrixDataset(),
    dates: [MATRIX_DATE],
    ctx: MATRIX_CTX,
    rules: matrixRules(),
    shifts: SHIFTS,
  });
  expect(data.exceptions).toBe(violationsOf(facts).length);
  expect(data.exceptions).toBe(0); // ca Ro của Chương và Yến không phải vi phạm (ADR 0001)
  expect(data.pendingHead).toEqual({ total: 2, byUnit: { Mountain: 1, Ocean: 1 } });
  expect(data.pendingAdmin).toBe(1);

  const doc = renderCeoDaily(data);
  const json = JSON.stringify(doc);
  expect(json).toContain('60.0%');
  expect(json).toContain('75.0%');
  expect(json).toContain(LABELS.ceoDaily.unitCount('Mountain', 1));
  expect(json).toContain(LABELS.ceoDaily.unitCount('Ocean', 1));
});

test('ceoDaily: đơn không có người duyệt được đếm vào Chờ Admin, không vào Chờ Head', () => {
  const dataset = matrixDataset();
  dataset.requests.push(
    makeRequest({
      personnelId: id('an'),
      type: 'NO_LOGWORK',
      shift: null,
      approver: null,
      createdAt: new Date('2026-12-08T05:30:00Z'),
    }),
  );
  const data = ceoDailyData(input({ role: 'CEO' }, { dataset }), MATRIX_DATE);
  expect(data.pendingAdmin).toBe(2);
  expect(data.pendingHead).toEqual({ total: 2, byUnit: { Mountain: 1, Ocean: 1 } });
  expect(JSON.stringify(renderCeoDaily(data))).toContain(
    JSON.stringify({ label: LABELS.ceoDaily.metric.pendingAdmin, value: '2' }),
  );
});

test('ceoDaily: nhãn đơn chờ Admin là "Pending Admin", không dùng "HR" (design 13 #11)', () => {
  const json = JSON.stringify(renderCeoDaily(ceoDailyData(input({ role: 'CEO' }), MATRIX_DATE)));
  expect(LABELS.ceoDaily.metric.pendingAdmin).toBe(LABELS.ceoWeekly.metric.pendingAdmin);
  expect(json).toContain('"label":"Pending Admin"');
  expect(json).not.toContain('Pending HR');
});

test('ceoDaily: không chứa tên nhân viên', () => {
  const json = JSON.stringify(renderCeoDaily(ceoDailyData(input({ role: 'CEO' }), MATRIX_DATE)));
  for (const e of world().employees) {
    expect(json).not.toContain(e.fullName);
    expect(json).not.toContain(e.personnelId);
  }
});
