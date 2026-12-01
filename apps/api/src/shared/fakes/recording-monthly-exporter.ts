import type { MonthlyExporter } from '../ports/reports.js';

export class RecordingMonthlyExporter implements MonthlyExporter {
  readonly calls: { month: { year: number; month: number }; now: Date }[] = [];

  export(month: { year: number; month: number }, now: Date): Promise<{ fileName: string; url: string }> {
    this.calls.push({ month: { ...month }, now });
    const fileName = `BangCong_${month.year}-${String(month.month).padStart(2, '0')}.xlsx`;
    return Promise.resolve({ fileName, url: `memory://HR_Exports/${fileName}` });
  }
}
