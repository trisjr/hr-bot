import { expect, test } from 'vitest';
import { RecordingMonthlyExporter } from './recording-monthly-exporter.js';

test('ghi lại lượt gọi và trả url theo tháng', async () => {
  const exporter = new RecordingMonthlyExporter();
  const now = new Date('2027-01-04T03:30:00Z');
  const result = await exporter.export({ year: 2026, month: 12 }, now);
  expect(result).toEqual({
    fileName: 'BangCong_2026-12.xlsx',
    url: 'memory://HR_Exports/BangCong_2026-12.xlsx',
  });
  expect(exporter.calls).toEqual([{ month: { year: 2026, month: 12 }, now }]);
});
