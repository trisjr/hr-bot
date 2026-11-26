import { describe, expect, it } from 'vitest';
import type { LogworkLine } from '../../shared/ports/logwork.js';
import type { LocalDate, LocalTime } from '../../shared/time.js';
import { mergeReadings, readTaskForDate } from './day-reading.js';
import type { TaskReading } from './day-reading.js';
import { LogworkReadError } from './errors.js';
import { loadFixture } from './fixtures.js';

const d = (s: string) => s as LocalDate;
const read = (fixture: string, date: string) => readTaskForDate(loadFixture(fixture).markdown_description, d(date));
const line = (time: string, content: string): LogworkLine => ({
  time: time as LocalTime,
  category: 'Dev',
  content,
  status: 'Done',
});

describe('readTaskForDate', () => {
  it('ghi chú con có "Thứ" và ngày không làm ngày thành Lỗi đọc', () => {
    const md = '### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n  - Thứ 2 tuần sau 2026-12-01 họp review\n';
    const r = readTaskForDate(md, d('2026-11-23'));
    expect(r.kind).toBe('lines');
    if (r.kind === 'lines') expect(r.lines.map((l) => l.content)).toEqual(['A']);
  });

  it('có dòng cho ngày', () => {
    const r = read('synthetic-ms-w48.json', '2026-11-23');
    expect(r.kind).toBe('lines');
    if (r.kind === 'lines') expect(r.lines.map((l) => l.time)).toEqual(['09:30', '11:00', '15:20']);
  });

  it('có tiêu đề ngày nhưng không có dòng → none; ngày không có tiêu đề → none', () => {
    expect(read('synthetic-px-w48.json', '2026-11-24')).toEqual({ kind: 'none' });
    expect(read('synthetic-ms-w48.json', '2026-11-26')).toEqual({ kind: 'none' });
  });

  it('mô tả rỗng → none', () => {
    expect(read('synthetic-empty.json', '2026-11-23')).toEqual({ kind: 'none' });
    expect(readTaskForDate(null, d('2026-11-23'))).toEqual({ kind: 'none' });
    expect(readTaskForDate('', d('2026-11-23'))).toEqual({ kind: 'none' });
    expect(readTaskForDate('  \n ', d('2026-11-23'))).toEqual({ kind: 'none' });
  });

  it('thiếu trường markdown_description → unreadable', () => {
    expect(read('synthetic-no-markdown-field.json', '2026-11-23').kind).toBe('unreadable');
  });

  it('mô tả không có tiêu đề ngày → unreadable', () => {
    expect(read('synthetic-bad-no-headings.json', '2026-11-23').kind).toBe('unreadable');
  });

  it('tiêu đề lệch thứ → unreadable khi trùng ngày hoặc trùng thứ, ngày khác thì none', () => {
    expect(read('synthetic-bad-weekday.json', '2026-11-25').kind).toBe('unreadable');
    expect(read('synthetic-bad-weekday.json', '2026-11-24').kind).toBe('unreadable');
    expect(read('synthetic-bad-weekday.json', '2026-11-26')).toEqual({ kind: 'none' });
  });

  it('tiêu đề ngày không tồn tại → unreadable', () => {
    const md = '### Thứ 3 (2026-02-30)\n- [09:00] Dev — A (Status: Done)\n';
    expect(readTaskForDate(md, d('2026-11-24')).kind).toBe('unreadable');
    const withValid = '### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n### Thứ 3 (2026-02-30)\n';
    expect(readTaskForDate(withValid, d('2026-11-24')).kind).toBe('unreadable');
  });

  it('tiêu đề lạ xen giữa tiêu đề chuẩn: hỏi ngày của nó → unreadable, ngày trước không lẫn dòng ngày sau', () => {
    const md =
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n' +
      '### Thứ 3 (2026-11-24)\n- [10:00] Dev — B (Status: Done)\n' +
      '### Thứ Tư (2026-11-25)\n- [11:00] Dev — C (Status: Done)\n' +
      '### Thứ 5 (2026-11-26)\n- [12:00] Dev — D (Status: Done)\n';
    expect(readTaskForDate(md, d('2026-11-25')).kind).toBe('unreadable');
    expect(readTaskForDate(md, d('2026-11-24'))).toEqual({
      kind: 'lines',
      lines: [{ time: '10:00', category: 'Dev', content: 'B', status: 'Done' }],
    });
    expect(readTaskForDate(md, d('2026-11-26')).kind).toBe('lines');
    // ngày không có tiêu đề nào, mà mô tả có tiêu đề lạ: phân vân → unreadable, không phải none
    expect(readTaskForDate(md, d('2026-11-27')).kind).toBe('unreadable');
    // ngày chuẩn không có dòng nào + tiêu đề lạ ở nơi khác → unreadable
    const emptyDay = '### Thứ 2 (2026-11-23)\n### Thứ 4 - 2026-11-25\n- [11:00] Dev — C (Status: Done)\n';
    expect(readTaskForDate(emptyDay, d('2026-11-23')).kind).toBe('unreadable');
    expect(readTaskForDate(emptyDay, d('2026-11-25')).kind).toBe('unreadable');
  });

  it('ngày có dòng không nhận ra và không có dòng hợp lệ → unreadable; có cả hai → lines', () => {
    const onlyBad = '### Thứ 2 (2026-11-23)\n- [09:00] Dev Fix bug\n';
    expect(readTaskForDate(onlyBad, d('2026-11-23')).kind).toBe('unreadable');
    const mixed = '### Thứ 2 (2026-11-23)\n- [09:00] Dev Fix bug\n- [10:00] Dev — A (Status: Done)\n';
    const r = readTaskForDate(mixed, d('2026-11-23'));
    expect(r.kind).toBe('lines');
    if (r.kind === 'lines') expect(r.lines).toHaveLength(1);
  });

  it('dòng thiếu status vẫn là dòng', () => {
    const r = read('synthetic-missing-status.json', '2026-11-23');
    expect(r).toEqual({ kind: 'lines', lines: [{ time: '09:00', category: 'Dev', content: 'Fix bug', status: '' }] });
  });

  it('task W01 năm cũ không sinh dòng giả', () => {
    expect(read('synthetic-ms-w01-2026.json', '2027-01-04')).toEqual({ kind: 'none' });
    for (const date of ['2025-12-29', '2026-01-01']) {
      const r = read('synthetic-ms-w01-2026.json', date);
      expect(r.kind).toBe('lines');
      if (r.kind === 'lines') expect(r.lines).toHaveLength(1);
    }
  });

  it('W52, W53', () => {
    expect(read('synthetic-ms-w52.json', '2026-12-21').kind).toBe('lines');
    const w53 = read('synthetic-ms-w53.json', '2027-01-01');
    expect(w53.kind).toBe('lines');
    if (w53.kind === 'lines') {
      expect(w53.lines).toHaveLength(1);
      expect(w53.lines[0]!.time).toBe('16:00');
    }
    expect(read('synthetic-ms-w53.json', '2026-12-31')).toEqual({ kind: 'none' });
  });
});

describe('mergeReadings', () => {
  it('có dòng → Có', () => {
    const readings: { taskId: string; reading: TaskReading }[] = [
      { taskId: '1', reading: { kind: 'lines', lines: [line('09:00', 'A'), line('10:00', 'B')] } },
      { taskId: '2', reading: { kind: 'none' } },
    ];
    expect(mergeReadings(readings, null)).toEqual({
      status: 'Có',
      lines: [line('09:00', 'A'), line('10:00', 'B')],
      error: null,
    });
  });

  it('gộp nhiều project theo giờ, cùng giờ giữ thứ tự đầu vào', () => {
    const a = [line('09:30', 'a1'), line('11:00', 'a2'), line('15:20', 'a3')];
    const b = [line('10:00', 'b1'), line('14:00', 'b2')];
    const r = mergeReadings(
      [
        { taskId: '1', reading: { kind: 'lines', lines: a } },
        { taskId: '2', reading: { kind: 'lines', lines: b } },
      ],
      null,
    );
    expect(r.status).toBe('Có');
    expect(r.lines.map((l) => l.time)).toEqual(['09:30', '10:00', '11:00', '14:00', '15:20']);

    const same = mergeReadings(
      [
        { taskId: '1', reading: { kind: 'lines', lines: [line('09:00', 'first')] } },
        { taskId: '2', reading: { kind: 'lines', lines: [line('09:00', 'second')] } },
      ],
      null,
    );
    expect(same.lines.map((l) => l.content)).toEqual(['first', 'second']);
  });

  it('có task nhưng không có dòng → Không; không có task → Không', () => {
    const none: TaskReading = { kind: 'none' };
    expect(
      mergeReadings(
        [
          { taskId: '1', reading: none },
          { taskId: '2', reading: none },
        ],
        null,
      ),
    ).toEqual({ status: 'Không', lines: [], error: null });
    expect(mergeReadings([], null)).toEqual({ status: 'Không', lines: [], error: null });
  });

  it('task không đọc được → Lỗi đọc', () => {
    const r = mergeReadings(
      [
        { taskId: '1', reading: { kind: 'none' } },
        { taskId: '9011', reading: { kind: 'unreadable', reason: 'lệch thứ' } },
      ],
      null,
    );
    expect(r.status).toBe('Lỗi đọc');
    expect(r.lines).toEqual([]);
    expect(r.error).toContain('9011');
    expect(r.error).toContain('lệch thứ');
  });

  it('API lỗi → Lỗi đọc', () => {
    const r = mergeReadings([], new LogworkReadError('http', 'ClickUp trả HTTP 500', 500));
    expect(r.status).toBe('Lỗi đọc');
    expect(r.error).toContain('500');
  });

  it('ưu tiên Có trên Lỗi đọc', () => {
    const r = mergeReadings(
      [
        { taskId: '1', reading: { kind: 'lines', lines: [line('09:00', 'A')] } },
        { taskId: '2', reading: { kind: 'unreadable', reason: 'x' } },
      ],
      new LogworkReadError('http', 'ClickUp trả HTTP 500', 500),
    );
    expect(r.status).toBe('Có');
    expect(r.error).toBeNull();
  });
});
