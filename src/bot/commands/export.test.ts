import { describe, expect, test } from 'vitest';
import { allActions } from '../../cards/testing.js';
import type { MonthlyExporter } from '../../shared/ports/reports.js';
import type { Reply } from '../deps.js';
import { makeTestDeps, vn, type TestDeps } from '../testing/fixtures.js';
import { parseMonthArg, runExport } from './export.js';

const NOW = vn('2026-12-01', '09:00');

function recorder(events: string[]) {
  const replies: Parameters<Reply>[0][] = [];
  const reply: Reply = (c) => {
    replies.push(c);
    events.push('text' in c ? `reply:${c.text}` : 'reply:card');
    return Promise.resolve();
  };
  return { replies, reply };
}

function trackExporter(t: TestDeps, events: string[]) {
  const inner = t.deps.exporter;
  t.deps.exporter = {
    export: (month, now) => {
      events.push(`export:${month.month}/${month.year}`);
      return inner.export(month, now);
    },
  };
  t.deps.rescanLeaves = () => {
    events.push('rescan');
    return Promise.resolve();
  };
}

describe('parseMonthArg', () => {
  test('không tham số: tháng hiện tại theo giờ VN; nhận MM/YYYY; tháng sai thì null', () => {
    expect(parseMonthArg('', vn('2026-12-01', '00:30'))).toEqual({ year: 2026, month: 12 });
    expect(parseMonthArg('11/2026', NOW)).toEqual({ year: 2026, month: 11 });
    expect(parseMonthArg('13/2026', NOW)).toBeNull();
    expect(parseMonthArg('2026-11', NOW)).toBeNull();
  });
});

describe('/xuatcong', () => {
  for (const who of ['TNM010', 'TNM001']) {
    test(`/xuatcong: ${who === 'TNM010' ? 'Head' : 'Member'} bị từ chối, exporter không được gọi`, async () => {
      const t = makeTestDeps(NOW);
      const { replies, reply } = recorder([]);
      await runExport(t.deps, t.employee(who), '', reply);
      expect(replies).toEqual([{ text: 'Chỉ Admin dùng được /xuatcong.' }]);
      expect(t.exporter.calls).toEqual([]);
      expect(t.rescans.count).toBe(0);
    });
  }

  test('/xuatcong không tham số: tháng hiện tại', async () => {
    const t = makeTestDeps(NOW);
    await runExport(t.deps, t.employee('TNM020'), '', recorder([]).reply);
    expect(t.exporter.calls.map((c) => c.month)).toEqual([{ year: 2026, month: 12 }]);
  });

  test('/xuatcong 11/2026', async () => {
    const t = makeTestDeps(NOW);
    await runExport(t.deps, t.employee('TNM020'), '11/2026', recorder([]).reply);
    expect(t.exporter.calls.map((c) => c.month)).toEqual([{ year: 2026, month: 11 }]);
  });

  test('/xuatcong 13/2026: hướng dẫn', async () => {
    const t = makeTestDeps(NOW);
    const { replies, reply } = recorder([]);
    await runExport(t.deps, t.employee('TNM020'), '13/2026', reply);
    expect(replies).toHaveLength(1);
    expect('text' in replies[0]! && replies[0].text).toContain('Cách dùng');
    expect(t.exporter.calls).toEqual([]);
  });

  test('/xuatcong: trả lời Đang tạo trước, quét lại nghỉ phép trước khi xuất, rồi gửi link', async () => {
    const t = makeTestDeps(NOW);
    const events: string[] = [];
    trackExporter(t, events);
    const { replies, reply } = recorder(events);
    await runExport(t.deps, t.employee('TNM020'), '11/2026', reply);
    expect(events).toEqual(['reply:Đang tạo bảng công tháng 11/2026…', 'rescan', 'export:11/2026', 'reply:card']);
    const last = replies.at(-1)!;
    if (!('card' in last)) throw new Error('cần thẻ');
    expect(allActions(last.card)).toEqual([
      { type: 'Action.OpenUrl', title: 'Mở file', url: 'memory://HR_Exports/BangCong_2026-11.xlsx' },
    ]);
  });

  test('2 lượt /xuatcong cùng tháng chạy lần lượt', async () => {
    const t = makeTestDeps(NOW);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const started: number[] = [];
    let n = 0;
    const slow: MonthlyExporter = {
      export: async () => {
        const id = ++n;
        started.push(id);
        if (id === 1) await gate;
        return { fileName: `f${id}`, url: `u${id}` };
      },
    };
    t.deps.exporter = slow;
    const admin = t.employee('TNM020');
    const first = runExport(t.deps, admin, '10/2026', recorder([]).reply);
    const second = runExport(t.deps, admin, '10/2026', recorder([]).reply);
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toEqual([1]);
    release();
    await Promise.all([first, second]);
    expect(started).toEqual([1, 2]);
  });

  test('exporter lỗi: trả lời lỗi', async () => {
    const t = makeTestDeps(NOW);
    t.deps.exporter = { export: () => Promise.reject(new Error('Graph 500')) };
    const { replies, reply } = recorder([]);
    await runExport(t.deps, t.employee('TNM020'), '11/2026', reply);
    const last = replies.at(-1)!;
    expect('text' in last && last.text).toContain('Không tạo được bảng công tháng 11/2026');
    expect(t.logger.lines.some((l) => l.startsWith('ERROR'))).toBe(true);
  });
});
