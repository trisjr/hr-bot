import { readdirSync, readFileSync } from 'node:fs';
import type { LogworkLine } from '../../shared/ports/logwork.js';
import type { IsoWeek } from '../../shared/time.js';

/** Kết quả mong đợi, do người nhận mẫu thật điền tay sau khi đối chiếu với giao diện ClickUp. Chỉ file `real-*.json` bắt buộc có. */
export interface FixtureExpected {
  /** Tuần ISO của tên task; `classifyTaskName(name, isoWeek.week)` phải ra `match` với `project` này. */
  isoWeek: IsoWeek;
  project: string;
  /** Mọi ngày parser phải đọc ra, theo thứ tự xuất hiện. */
  days: { date: string; lines: LogworkLine[] }[];
  /** Kết quả `getWeeklyTaskCounts` cho riêng task này (tùy chọn). */
  weekly?: { done: number; inProgress: number };
}

/** Task thô ở dạng JSON của ClickUp, dùng cho test. */
export interface FixtureTask {
  id: string;
  name: string;
  assignees: { id: number | string }[];
  date_updated?: string;
  markdown_description?: string | null;
  expected?: FixtureExpected;
}

const DIR = new URL('./__fixtures__/', import.meta.url);

export function loadFixture(name: string): FixtureTask {
  return JSON.parse(readFileSync(new URL(name, DIR), 'utf8')) as FixtureTask;
}

export function listFixtures(prefix: string): string[] {
  return readdirSync(DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort();
}
