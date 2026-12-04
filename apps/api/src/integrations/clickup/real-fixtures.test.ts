import { describe, expect, it } from 'vitest';
import type { LogworkLine } from '../../shared/ports/logwork.js';
import { addDays, isoWeekOf } from '../../shared/time.js';
import { listFixtures, loadFixture } from './fixtures.js';
import type { FixtureTask } from './fixtures.js';
import { createClickUpLogworkSource } from './logwork-source.js';
import { parseDescription } from './parser.js';
import { classifyTaskName } from './task-name.js';
import { mondayOfIsoWeek } from './week.js';
import { createVirtualTime } from './virtual-time.js';

/*
 * Mẫu thật (DoD #5, cần E4): các file `__fixtures__/real-<mã project>-w<tuần>.json`.
 *
 * Mỗi file là JSON thô của một task từ ClickUp API (đã ẩn danh, giữ nguyên cấu trúc, escape, số tuần),
 * thêm trường `expected` do người nhận mẫu điền tay sau khi đối chiếu với giao diện ClickUp:
 *
 *   "expected": {
 *     "isoWeek": { "year": 2026, "week": 48 },
 *     "project": "MS",
 *     "days": [{ "date": "2026-11-23", "lines": [{ "time": "09:30", "category": "Dev", "content": "Login form", "status": "In Progress" }] }],
 *     "weekly": { "done": 0, "inProgress": 1 }
 *   }
 *
 * `days` liệt kê mọi ngày có tiêu đề trong mô tả (ngày không có dòng thì `"lines": []`). Các ngày khác của tuần phải ra `Không`.
 * Cần ít nhất 3 file từ ít nhất 2 project. Chưa có file nào thì chỉ chạy test "TREO" bên dưới.
 */

const files = listFixtures('real-');

function expectedOf(file: string): NonNullable<FixtureTask['expected']> {
  const expected = loadFixture(file).expected;
  if (!expected) throw new Error(`${file} thiếu trường "expected" (xem hướng dẫn ở đầu real-fixtures.test.ts)`);
  return expected;
}

/** Mã nhân sự của người được giao task trong mẫu. */
const PERSON = 'TNM001';

function sourceFor(task: FixtureTask) {
  const vt = createVirtualTime(new Date('2026-11-25T10:30:00Z'));
  const fakeFetch = (() => Promise.resolve(new Response(JSON.stringify({ tasks: [task] }), { status: 200 }))) as typeof fetch;
  const employees = { list: () => Promise.resolve([{ personnelId: PERSON, clickUpUserId: String(task.assignees[0]!.id) }]) };
  const source = createClickUpLogworkSource({
    apiToken: 'pk_test',
    teamId: 'T1',
    clock: vt.clock,
    fetch: fakeFetch,
    sleep: vt.sleep,
    employees,
  });
  return { vt, source };
}

describe('mẫu thật', () => {
  if (files.length === 0) {
    it('TREO (cần E4): chưa có real-*.json trong __fixtures__/ nên DoD #5 chưa đạt', () => {
      expect(files).toEqual([]);
    });
    return;
  }

  it('có ít nhất 3 file từ ít nhất 2 project', () => {
    const projects = new Set(files.map((f) => expectedOf(f).project));
    expect(files.length).toBeGreaterThanOrEqual(3);
    expect(projects.size).toBeGreaterThanOrEqual(2);
  });

  describe.each(files)('%s', (file) => {
    const task = loadFixture(file);
    const expected = expectedOf(file);
    const markdown = task.markdown_description ?? '';

    it('tên task khớp mẫu, đúng project và tuần', () => {
      expect(classifyTaskName(task.name, expected.isoWeek.week)).toMatchObject({ kind: 'match', project: expected.project });
    });

    it('parser đọc ra đúng các ngày và dòng, không còn dòng hay tiêu đề không đọc được', () => {
      const parsed = parseDescription(markdown);
      expect(parsed.invalidHeadings).toEqual([]);
      expect(parsed.days.map((d) => d.unrecognized)).toEqual(parsed.days.map(() => []));
      expect(parsed.days.every((d) => !d.weekdayMismatch)).toBe(true);
      expect(parsed.days.map((d) => ({ date: d.date, lines: d.lines }))).toEqual(expected.days);
    });

    it('getDailyLogwork: ngày có dòng → Có, ngày có tiêu đề không dòng hoặc không có tiêu đề → Không', async () => {
      const monday = mondayOfIsoWeek(expected.isoWeek);
      const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
      for (const date of week) expect(isoWeekOf(date)).toEqual(expected.isoWeek);

      const byDate = new Map<string, LogworkLine[]>(expected.days.map((d) => [d.date, d.lines]));
      for (const date of week) {
        const lines = byDate.get(date) ?? [];
        const { vt, source } = sourceFor(task);
        const result = await vt.run(source.getDailyLogwork(PERSON, date));
        expect(result, date).toEqual(
          lines.length > 0 ? { status: 'Có', lines, error: null } : { status: 'Không', lines: [], error: null },
        );
      }
    });

    if (expected.weekly) {
      it('getWeeklyTaskCounts khớp expected.weekly', async () => {
        const { vt, source } = sourceFor(task);
        const counts = await vt.run(source.getWeeklyTaskCounts([PERSON], expected.isoWeek));
        expect(counts[PERSON]).toEqual(expected.weekly);
      });
    }
  });
});
