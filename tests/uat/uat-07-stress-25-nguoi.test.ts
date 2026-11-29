/**
 * UAT #7. Spec gốc mục III: "25 nhân sự bấm đồng thời (Stress Test) → 100% bản ghi lưu thành công vào SharePoint List,
 * không lỗi ghi đồng thời (Concurrency)."
 * Design: mục 2 ("mất lượt bấm khi nhiều người bấm cùng lúc" là thất bại dù code vẫn chạy), mục 5 (hàng đợi theo
 * RecordID, Title unique, ETag, thử lại 412/429; hàm biến đổi đặt giá trị tuyệt đối; log điều chỉnh ghi sau mutate),
 * mục 16 (UAT #7 ↔ mục 5).
 * Spec khác design: không. Ngoài 25 người bấm cùng lúc, roadmap P2 thêm "25 lượt cùng lúc vào cùng 1 bản ghi"; định nghĩa
 * "lượt" và thước đo ở tests/uat/README.md. Lõi stress (`scripts/stress/stress.ts`) gọi thẳng handler `routeAction`,
 * ở đây trên SharePoint giả (`fake-site`) có chèn lỗi 412 và 429; chạy trên SharePoint thật là `pnpm stress` (cần E1b).
 */
import { describe, expect, it } from 'vitest';
import { formatReport, runStress } from '../../scripts/stress/stress.js';
import { FAKE_WORK_DATE, fakeStressWorld, statusCount } from '../../scripts/stress/testing.js';

describe('UAT #7: 25 người bấm đồng thời, store SharePoint (giả) có lỗi 412 và 429', () => {
  it.each([1, 2, 3, 4, 5])(
    'seed %i: 25 bản ghi mới đủ In sáng; 25 lượt vào 1 bản ghi đủ mốc, đủ 24 dòng log; 0 reject, 0 notice',
    async (seed) => {
      const { site, instances } = await fakeStressWorld({ seed });
      site.fake.failNext({ method: 'PATCH' }, { status: 412 }, 5);
      site.fake.failNext({ method: 'POST' }, { status: 429, retryAfter: 1 }, 10);

      const r = await runStress(instances, FAKE_WORK_DATE);

      expect(r.ok, formatReport(r)).toBe(true);
      expect(r.crowd).toMatchObject({ turns: 25, rejected: [], notices: [], problems: [], logLines: { actual: 0, expected: 0 } });
      expect(r.sameRecord).toMatchObject({ turns: 25, rejected: [], notices: [], problems: [], logLines: { actual: 24, expected: 24 } });
      expect(site.fake.itemsOf('HR_Attendance_Records')).toHaveLength(25);
      // Lỗi chèn vào đã thật sự xảy ra, nên đường thử lại của repo đã chạy.
      expect(statusCount(site, 412)).toBe(5);
      expect(statusCount(site, 429)).toBe(10);
    },
  );

  it.skip('cần E1b: pnpm stress trên SharePoint thật của HR-Bot-Dev (Sites.Selected), 0 reject, 0 notice, không mất lượt nào', () => {});
});
