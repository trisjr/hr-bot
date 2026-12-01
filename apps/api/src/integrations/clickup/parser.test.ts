import { describe, expect, it } from 'vitest';
import { loadFixture } from './fixtures.js';
import { parseDescription } from './parser.js';

const md = (name: string) => loadFixture(name).markdown_description ?? '';

describe('parseDescription', () => {
  it('mẫu A: 3 ngày, dòng con bị bỏ qua', () => {
    const parsed = parseDescription(md('synthetic-ms-w48.json'));
    expect(parsed.invalidHeadings).toEqual([]);
    expect(parsed.days.map((d) => d.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25']);
    expect(parsed.days[0]!.lines).toEqual([
      { time: '09:30', category: 'Dev', content: 'Login form', status: 'In Progress' },
      { time: '11:00', category: 'Review', content: 'PR #12', status: 'Done' },
      { time: '15:20', category: 'Meeting', content: 'Sprint planning', status: 'Done' },
    ]);
    expect(parsed.days.every((d) => d.unrecognized.length === 0)).toBe(true);
    expect(parsed.days.every((d) => !d.weekdayMismatch)).toBe(true);
  });

  it('mẫu B: tiêu đề in đậm, dòng không bullet, ký tự bị escape, ngày không có dòng', () => {
    const parsed = parseDescription(md('synthetic-px-w48.json'));
    expect(parsed.days).toHaveLength(2);
    expect(parsed.days[0]!.date).toBe('2026-11-23');
    expect(parsed.days[0]!.lines).toEqual([
      { time: '10:00', category: 'Dev', content: 'Login form', status: 'In Progress' },
      { time: '14:00', category: 'QA', content: 'Smoke test', status: 'Done' },
    ]);
    expect(parsed.days[1]!.date).toBe('2026-11-24');
    expect(parsed.days[1]!.lines).toEqual([]);
    expect(parsed.days[1]!.unrecognized).toEqual([]);
  });

  it('dòng con có dạng giống dòng chính bị bỏ qua', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev — Cha (Status: Done)\n  - [10:30] Dev — Nested (Status: Done)\n',
    );
    expect(parsed.days[0]!.lines.map((l) => l.content)).toEqual(['Cha']);
    expect(parsed.days[0]!.unrecognized).toEqual([]);
  });

  it('thiếu status: dòng vẫn có, status rỗng', () => {
    const parsed = parseDescription(md('synthetic-missing-status.json'));
    expect(parsed.days[0]!.lines).toEqual([{ time: '09:00', category: 'Dev', content: 'Fix bug', status: '' }]);
  });

  it('dòng không đọc được vào unrecognized của ngày', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev Fix bug\nGhi chú linh tinh\n- [25:00] Dev — Sai giờ (Status: Done)\n',
    );
    expect(parsed.days[0]!.lines).toEqual([]);
    expect(parsed.days[0]!.unrecognized).toEqual([
      '[09:00] Dev Fix bug',
      'Ghi chú linh tinh',
      '[25:00] Dev — Sai giờ (Status: Done)',
    ]);
  });

  it('dòng trước tiêu đề đầu tiên bị bỏ', () => {
    const parsed = parseDescription('Báo cáo tuần\n### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n');
    expect(parsed.days).toHaveLength(1);
    expect(parsed.days[0]!.unrecognized).toEqual([]);
  });

  it('tiêu đề lệch thứ: weekdayMismatch; ngày không tồn tại: invalidHeadings', () => {
    const wrong = parseDescription('### Thứ 3 (2026-11-25)\n- [09:00] Dev — A (Status: Done)\n');
    expect(wrong.days[0]!.date).toBe('2026-11-25');
    expect(wrong.days[0]!.weekdayMismatch).toBe(true);
    expect(wrong.days[0]!.claimedWeekdays).toEqual([2]);

    const bad = parseDescription('### Thứ 3 (2026-02-30)\n- [09:00] Dev — A (Status: Done)\n');
    expect(bad.days).toEqual([]);
    expect(bad.invalidHeadings).toHaveLength(1);
  });

  it.each(['Chủ nhật (2026-11-29)', 'CN (2026-11-29)', 'Thứ 8 (2026-11-29)'])('ba dạng Chủ nhật: %s', (heading) => {
    const parsed = parseDescription(`### ${heading}\n- [09:00] Dev — A (Status: Done)\n`);
    expect(parsed.days[0]!.date).toBe('2026-11-29');
    expect(parsed.days[0]!.weekdayMismatch).toBe(false);
  });

  it('tiêu đề ngày có thể mang tiền tố bullet', () => {
    const parsed = parseDescription(
      '- **Thứ 2 (2026-11-23)**\n  - [09:00] Dev — A (Status: Done)\n* Thứ 3 (2026-11-24)\n  * [10:00] Dev — B (Status: Done)\n',
    );
    expect(parsed.invalidHeadings).toEqual([]);
    expect(parsed.days.map((d) => [d.date, d.lines.map((l) => l.content)])).toEqual([
      ['2026-11-23', ['A']],
      ['2026-11-24', ['B']],
    ]);
  });

  it.each(['Thứ Tư (2026-11-25)', 'Thứ 4 - 2026-11-25', 'Thứ 4 2026-11-25:', '**Thứ Tư 25/11/2026**', 'Thứ 4 (2026/11/25)'])(
    'tiêu đề viết lạ %s: vào invalidHeadings và kết thúc ngày đang đọc',
    (odd) => {
      const parsed = parseDescription(
        `### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n- ${odd}\n- [10:00] Dev — B (Status: Done)\n### Thứ 5 (2026-11-26)\n- [11:00] Dev — C (Status: Done)\n`,
      );
      expect(parsed.invalidHeadings).toHaveLength(1);
      expect(parsed.days.map((d) => [d.date, d.lines.map((l) => l.content)])).toEqual([
        ['2026-11-23', ['A']],
        ['2026-11-26', ['C']],
      ]);
    },
  );

  it.each(['Thứ 2 tuần sau 2026-12-01 họp review', 'Thứ Tư 2026-11-25 chốt scope', 'Chủ nhật 2026-11-29 deploy'])(
    'ghi chú con thụt sâu hơn dòng chính, dù có "Thứ" và ngày (%s): không phải tiêu đề lạ',
    (note) => {
      const parsed = parseDescription(
        `### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n  - ${note}\n- [10:00] Dev — B (Status: Done)\n### Thứ 3 (2026-11-24)\n- [11:00] Dev — C (Status: Done)\n`,
      );
      expect(parsed.invalidHeadings).toEqual([]);
      expect(parsed.days.map((d) => [d.date, d.lines.map((l) => l.content), d.unrecognized])).toEqual([
        ['2026-11-23', ['A', 'B'], []],
        ['2026-11-24', ['C'], []],
      ]);
    },
  );

  it('cùng nội dung ở mức thụt lề của dòng chính: vẫn là tiêu đề lạ, kết thúc ngày', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n- Thứ 2 tuần sau 2026-12-01 họp review\n- [10:00] Dev — B (Status: Done)\n',
    );
    expect(parsed.invalidHeadings).toEqual(['Thứ 2 tuần sau 2026-12-01 họp review']);
    expect(parsed.days.map((d) => [d.date, d.lines.map((l) => l.content)])).toEqual([['2026-11-23', ['A']]]);
  });

  it('dòng thụt lề nhưng chưa có dòng chính nào của ngày: vẫn xét là tiêu đề lạ', () => {
    const parsed = parseDescription('### Thứ 2 (2026-11-23)\n  - Thứ 2 tuần sau 2026-12-01 họp review\n');
    expect(parsed.invalidHeadings).toEqual(['Thứ 2 tuần sau 2026-12-01 họp review']);
  });

  it('dòng công việc hoặc ghi chú bắt đầu bằng "Thứ" không phải tiêu đề ngày', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Thứ tự ưu tiên — Sắp xếp backlog 2026-11-25 (Status: Done)\nThứ tự ưu tiên hạn 2026-11-25\n',
    );
    expect(parsed.invalidHeadings).toEqual([]);
    expect(parsed.days[0]!.lines.map((l) => l.category)).toEqual(['Thứ tự ưu tiên']);
    expect(parsed.days[0]!.unrecognized).toEqual(['Thứ tự ưu tiên hạn 2026-11-25']);
  });

  it('hai tiêu đề cùng ngày gộp thành một ngày', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev — A (Status: Done)\n### Thứ 3 (2026-11-24)\n### Thứ 2 (2026-11-23)\n- [10:00] Dev — B (Status: Done)\n',
    );
    expect(parsed.days.map((d) => d.date)).toEqual(['2026-11-23', '2026-11-24']);
    expect(parsed.days[0]!.lines.map((l) => l.content)).toEqual(['A', 'B']);
  });

  it('gạch ngang dài en dash được nhận; hạng mục chứa gạch nối thường tách đúng ở dấu đầu tiên', () => {
    const parsed = parseDescription(
      '### Thứ 2 (2026-11-23)\n- [09:00] Dev – Dùng en dash (Status: Done)\n- [10:00] Bug-fix — Lỗi login — chi tiết (Status: Done)\n',
    );
    expect(parsed.days[0]!.lines).toEqual([
      { time: '09:00', category: 'Dev', content: 'Dùng en dash', status: 'Done' },
      { time: '10:00', category: 'Bug-fix', content: 'Lỗi login — chi tiết', status: 'Done' },
    ]);
  });

  it('mô tả không có tiêu đề ngày, rỗng hoặc toàn khoảng trắng: không có ngày', () => {
    expect(parseDescription(md('synthetic-bad-no-headings.json'))).toEqual({ days: [], invalidHeadings: [] });
    expect(parseDescription('')).toEqual({ days: [], invalidHeadings: [] });
    expect(parseDescription('  \n \n')).toEqual({ days: [], invalidHeadings: [] });
  });

  it('chấp nhận CRLF và Unicode dạng NFD', () => {
    const nfd = '### Thứ 2 (2026-11-23)\r\n- [09:00] Dev — A (Status: Done)\r\n'.normalize('NFD');
    const parsed = parseDescription(nfd);
    expect(parsed.days[0]!.lines).toHaveLength(1);
  });

  // Test mẫu thật (real-*.json) nằm ở real-fixtures.test.ts.
});
