import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { expect, test } from 'vitest';
import type { AdjustmentLog } from '../shared/model/adjustment-log.js';
import type { DayInput } from '../shared/ports/attendance-rules.js';
import { parseLocalDate as d } from '../shared/time.js';
import { makeEmployee, makeRequest, PEOPLE, SHIFTS, world } from '../reports/testing/fixtures.js';
import { SHIFT, scriptedDay, scriptedRules } from '../reports/testing/scripted-rules.js';
import {
  detailColumns,
  LOG_COLUMNS,
  PENDING_BLOCK,
  REQUEST_COLUMNS,
  SHEET_NAMES,
  SUMMARY_COLUMNS,
  type MonthRows,
} from './columns.js';
import { buildMonthRows } from './month-rows.js';
import { writeWorkbook } from './workbook.js';

const DEC = { year: 2026, month: 12 };
const id = (p: keyof typeof PEOPLE) => PEOPLE[p].personnelId;

const log = (logId: string, recordId: string): AdjustmentLog => ({
  id: logId,
  at: new Date('2026-12-09T04:00:00Z'),
  actor: id('giang'),
  subject: id('an'),
  source: 'ADMIN_PROXY',
  recordId,
  field: 'InMorning',
  oldValue: null,
  newValue: '08:00',
  reason: 'Họp khách hàng',
});

function sampleRows(): MonthRows {
  const dataset = world();
  dataset.employees.push(makeEmployee({ personnelId: 'TNM902', fullName: 'Bùi Tiến Dũng', unit: 'Ocean' }));
  dataset.logs = [
    log('a', 'ATT-20261209-TNM001'),
    log('b', 'ATT-20261210-TNM002'),
    log('c', 'ATT-20270105-TNM001'), // tháng sau, không có
  ];
  dataset.requests = [
    makeRequest({ personnelId: id('an'), workDate: d('2026-12-09') }),
    makeRequest({ personnelId: id('binh'), type: 'NO_LOGWORK', shift: null, workDate: d('2026-12-10') }),
  ];
  const resolve = (i: DayInput) => {
    const p = i.employee.personnelId;
    if (p === id('binh') && i.workDate === d('2026-12-08')) return scriptedDay(SHIFT.leaveP, SHIFT.onTime);
    if (p === id('an') && i.workDate === d('2026-12-09')) return scriptedDay(SHIFT.lateWaiting, SHIFT.onTime);
    if (p === id('chi')) return i.workDate === d('2026-12-10') ? scriptedDay(SHIFT.onTime, SHIFT.onTime, { shortfall: 130 }) : undefined;
    return undefined;
  };
  return buildMonthRows({
    dataset,
    month: DEC,
    now: new Date('2027-01-04T03:30:00Z'),
    rules: scriptedRules(resolve),
    shifts: SHIFTS,
    goLiveDate: d('2026-12-07'),
  });
}

async function read(rows: MonthRows): Promise<ExcelJS.Workbook> {
  const bytes = await writeWorkbook(rows, DEC);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  return workbook;
}

function columnOf(headers: string[], header: string): number {
  const index = headers.indexOf(header);
  if (index < 0) throw new Error(`Không có cột ${header}`);
  return index + 1;
}

test('workbook: đọc lại đủ 3 sheet đúng tên', async () => {
  const workbook = await read(sampleRows());
  expect(workbook.worksheets.map((w) => w.name)).toEqual([
    'Tong_Hop_Cong',
    'Chi_Tiet_Thang',
    'Nhat_Ky_Dieu_Chinh',
  ]);
  expect(workbook.worksheets.map((w) => w.name)).toEqual(Object.values(SHEET_NAMES));
});

test('workbook: số dòng Tong_Hop_Cong bằng số người cộng dòng tiêu đề và khối Ca chờ', async () => {
  const rows = sampleRows();
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.summary)!;
  // 1 tiêu đề + người + 1 dòng trống + tên khối + tiêu đề khối + các ca chờ.
  expect(sheet.rowCount).toBe(1 + rows.summary.length + 3 + rows.pendingShifts.length);
  expect(rows.pendingShifts).toHaveLength(1);
  const titleRow = 1 + rows.summary.length + 2;
  expect(sheet.getCell(titleRow, 1).value).toBe(PENDING_BLOCK.title);
  expect(sheet.getCell(titleRow + 2, 1).value).toBe(PEOPLE.an.fullName);
  expect(sheet.getCell(titleRow + 2, 2).value).toBe('09/12/2026');
  expect(sheet.getCell(titleRow + 2, 3).value).toBe('Sáng');
});

test('workbook: mỗi ô Chi_Tiet_Thang có đúng một mã', async () => {
  const rows = sampleRows();
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.detail)!;
  const allowed = new Set(['X', 'P', 'Ô', 'KL', 'L', 'Ro', 'Chờ', '—']);
  const dayColumns = detailColumns(rows.daysInMonth).length;
  expect(sheet.rowCount).toBe(1 + rows.detail.length);
  let filled = 0;
  for (let r = 2; r <= sheet.rowCount; r++) {
    for (let c = 4; c <= dayColumns; c++) {
      const value = sheet.getCell(r, c).value;
      if (value === null || value === undefined) continue;
      filled += 1;
      expect(typeof value).toBe('string');
      expect(allowed.has(value as string)).toBe(true);
      expect(value).not.toMatch(/[+]|0\.5/);
    }
  }
  expect(filled).toBeGreaterThan(0);
});

test('workbook: ngày trước GoLiveDate ghi —', async () => {
  const rows = sampleRows();
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.detail)!;
  const headers = detailColumns(rows.daysInMonth).map((c) => c.header);
  const anRow = 2 + rows.detail.findIndex((r) => r.personnelId === id('an'));
  expect(sheet.getCell(anRow, columnOf(headers, '04 Sáng')).value).toBe('—');
  expect(sheet.getCell(anRow, columnOf(headers, '04 Chiều')).value).toBe('—');
  expect(sheet.getCell(anRow, columnOf(headers, '07 Sáng')).value).toBe('X');
  // Cuối tuần trước go-live cũng ghi — (và tô xám); cuối tuần từ go-live trở đi để trống.
  expect(sheet.getCell(anRow, columnOf(headers, '05 Sáng')).value).toBe('—');
  expect(sheet.getCell(anRow, columnOf(headers, '06 Chiều')).value).toBe('—');
  expect(sheet.getCell(anRow, columnOf(headers, '05 Sáng')).fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FFE7E6E6' } });
  expect(sheet.getCell(anRow, columnOf(headers, '12 Sáng')).value).toBeNull();
});

test('workbook: ô Chờ có nền vàng, ô cuối tuần có nền xám', async () => {
  const rows = sampleRows();
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.detail)!;
  const headers = detailColumns(rows.daysInMonth).map((c) => c.header);
  const anRow = 2 + rows.detail.findIndex((r) => r.personnelId === id('an'));
  const waiting = sheet.getCell(anRow, columnOf(headers, '09 Sáng'));
  expect(waiting.value).toBe('Chờ');
  expect(waiting.fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FFFFF2CC' } });
  const weekend = sheet.getCell(anRow, columnOf(headers, '12 Sáng'));
  expect(weekend.fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FFE7E6E6' } });
  const normal = sheet.getCell(anRow, columnOf(headers, '08 Sáng'));
  expect(normal.fill).toMatchObject({ type: 'pattern', pattern: 'none' });
});

test('workbook: ô mẫu Tong_Hop_Cong', async () => {
  const rows = sampleRows();
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.summary)!;
  const headers = SUMMARY_COLUMNS.map((c) => c.header);
  const binh = rows.summary.find((r) => r.personnelId === id('binh'))!;
  const row = 2 + rows.summary.indexOf(binh);
  expect(sheet.getCell(row, columnOf(headers, 'P')).value).toBe(0.5);
  expect(sheet.getCell(row, columnOf(headers, 'X')).value).toBe(binh.x);
  expect(sheet.getCell(row, columnOf(headers, 'Tổng công thực tế')).value).toBe(18.5);
  expect(sheet.getCell(row, columnOf(headers, 'P')).numFmt).toBe('0.0');
  const chi = rows.summary.find((r) => r.personnelId === id('chi'))!;
  const chiRow = 2 + rows.summary.indexOf(chi);
  expect(sheet.getCell(chiRow, columnOf(headers, 'Công bị trừ')).value).toBe(chi.deduction);
  expect(chi.deduction).toBe(0.25);
  expect(sheet.getCell(chiRow, columnOf(headers, 'Phút thiếu hụt lũy kế')).value).toBe(130);
  expect(sheet.getCell(row, columnOf(headers, 'Họ và tên')).value).toBe(PEOPLE.binh.fullName);
  // Số công là số, không phải chuỗi.
  expect(typeof sheet.getCell(row, columnOf(headers, 'X')).value).toBe('number');
});

test('workbook: Nhat_Ky_Dieu_Chinh có đủ dòng log và dòng đơn của tháng', async () => {
  const rows = sampleRows();
  expect(rows.logs).toHaveLength(2);
  expect(rows.requests).toHaveLength(2);
  const sheet = (await read(rows)).getWorksheet(SHEET_NAMES.log)!;
  // tiêu đề + log + dòng trống + tiêu đề + đơn
  expect(sheet.rowCount).toBe(1 + 2 + 1 + 1 + 2);
  expect(sheet.getCell(1, 1).value).toBe(LOG_COLUMNS[0]!.header);
  expect(sheet.getCell(2, 5).value).toBe('ATT-20261209-TNM001');
  expect(sheet.getCell(4, 1).value).toBeNull();
  expect(sheet.getCell(5, 1).value).toBe(REQUEST_COLUMNS[0]!.header);
  expect(sheet.getCell(6, 1).value).toBe(rows.requests[0]!.requestId);
});

test('workbook: workbook.ts không khai báo lại tiêu đề cột nào', () => {
  const source = readFileSync(new URL('./workbook.ts', import.meta.url), 'utf8');
  for (const column of [...SUMMARY_COLUMNS, ...LOG_COLUMNS, ...REQUEST_COLUMNS]) {
    if (column.header.length > 3) expect(source).not.toContain(`'${column.header}'`);
  }
});
