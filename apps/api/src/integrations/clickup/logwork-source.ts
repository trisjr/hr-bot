import type { Employee } from '../../shared/model/employee.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { DailyLogwork, LogworkSource, WeeklyTaskCounts } from '../../shared/ports/logwork.js';
import { isoWeekOf } from '../../shared/time.js';
import type { IsoWeek, LocalDate } from '../../shared/time.js';
import { createClickUpClient } from './client.js';
import { mergeReadings, readTaskForDate } from './day-reading.js';
import type { TaskReading } from './day-reading.js';
import { LogworkReadError } from './errors.js';
import { parseDescription } from './parser.js';
import { createRequestScheduler } from './scheduler.js';
import { classifyTaskName } from './task-name.js';
import { updatedAfterOf } from './week.js';
import { collectWeeklyLines, countLatest } from './weekly-counts.js';
import type { WeeklyLine } from './weekly-counts.js';

export interface ClickUpLogworkOptions {
  apiToken: string;
  teamId: string;
  clock: Clock;
  /** Đổi `personnelId` sang `clickUpUserId`. */
  employees: { list(): Promise<Pick<Employee, 'personnelId' | 'clickUpUserId'>[]> };
  /** Mặc định: `fetch` toàn cục. */
  fetch?: typeof fetch;
  /** Mặc định: `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  /** Mặc định 100. */
  rateLimitPerMinute?: number;
  /** Mặc định 4. */
  maxConcurrent?: number;
  /** Hạn chót tổng cho `getDailyLogwork`. Mặc định 20.000. */
  deadlineMs?: number;
  /** Hạn chót tổng cho `getWeeklyTaskCounts`. Mặc định 60.000. */
  weeklyDeadlineMs?: number;
  /** Mặc định: không làm gì. */
  onWarning?: (message: string) => void;
}

const USER_ID_RE = /^\d+$/;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createClickUpLogworkSource(opts: ClickUpLogworkOptions): LogworkSource {
  const sleep = opts.sleep ?? defaultSleep;
  const deadlineMs = opts.deadlineMs ?? 20_000;
  const weeklyDeadlineMs = opts.weeklyDeadlineMs ?? 60_000;
  const warn = opts.onWarning ?? (() => undefined);
  const scheduler = createRequestScheduler({
    clock: opts.clock,
    sleep,
    ...(opts.maxConcurrent !== undefined ? { maxConcurrent: opts.maxConcurrent } : {}),
    ...(opts.rateLimitPerMinute !== undefined ? { rateLimitPerMinute: opts.rateLimitPerMinute } : {}),
  });
  const client = createClickUpClient({
    apiToken: opts.apiToken,
    teamId: opts.teamId,
    fetch: opts.fetch ?? fetch,
    clock: opts.clock,
    sleep,
    scheduler,
  });
  const now = () => opts.clock.now().getTime();

  async function readDaily(clickUpUserId: string, date: LocalDate): Promise<DailyLogwork> {
    const week = isoWeekOf(date);
    const { tasks, failure } = await client.listAssignedTasks({
      assigneeIds: [clickUpUserId],
      updatedAfter: updatedAfterOf(week),
      deadlineAt: now() + deadlineMs,
    });
    const readings: { taskId: string; reading: TaskReading }[] = [];
    for (const task of tasks) {
      const match = classifyTaskName(task.name, week.week);
      if (match.kind === 'none') continue;
      if (match.kind === 'near') {
        readings.push({
          taskId: task.id,
          reading: { kind: 'unreadable', reason: 'tên task gần giống mẫu logwork nhưng không khớp mẫu' },
        });
        continue;
      }
      readings.push({ taskId: task.id, reading: readTaskForDate(task.markdown_description, date) });
    }
    return mergeReadings(readings, failure);
  }

  async function clickUpUserIdsOf(personnelIds: string[]): Promise<Map<string, string | null>> {
    const byPersonnelId = new Map((await opts.employees.list()).map((e) => [e.personnelId, e.clickUpUserId]));
    return new Map(personnelIds.map((id) => [id, byPersonnelId.get(id) ?? null]));
  }

  const inFlight = new Map<string, Promise<DailyLogwork>>();

  async function getDailyLogwork(personnelId: string, date: LocalDate): Promise<DailyLogwork> {
    const clickUpUserId = (await clickUpUserIdsOf([personnelId])).get(personnelId) ?? null;
    if (clickUpUserId === null || !USER_ID_RE.test(clickUpUserId)) {
      return { status: 'Lỗi đọc', lines: [], error: 'ClickUpUserId không hợp lệ (cần chuỗi số)' };
    }
    const key = `${clickUpUserId}|${date}`;
    const existing = inFlight.get(key);
    if (existing) return existing;
    const p = readDaily(clickUpUserId, date)
      .catch(
        (e: unknown): DailyLogwork => ({
          status: 'Lỗi đọc',
          lines: [],
          error: e instanceof LogworkReadError ? e.message : 'Lỗi không xác định khi đọc logwork',
        }),
      )
      .finally(() => {
        inFlight.delete(key);
      });
    inFlight.set(key, p);
    return p;
  }

  async function getWeeklyTaskCounts(personnelIds: string[], week: IsoWeek): Promise<WeeklyTaskCounts> {
    const clickUpIdByPersonnel = await clickUpUserIdsOf(personnelIds);
    const result: WeeklyTaskCounts = {};
    for (const personnelId of personnelIds) result[personnelId] = { done: 0, inProgress: 0 };
    const valid = new Set<string>();
    for (const clickUpId of new Set(clickUpIdByPersonnel.values())) {
      if (clickUpId === null) continue;
      if (USER_ID_RE.test(clickUpId)) valid.add(clickUpId);
      else warn(`Bỏ qua ClickUpUserId không hợp lệ: "${clickUpId}"`);
    }
    if (valid.size === 0) return result;

    const { tasks, failure } = await client.listAssignedTasks({
      assigneeIds: [...valid],
      updatedAfter: updatedAfterOf(week),
      deadlineAt: now() + weeklyDeadlineMs,
    });
    if (failure) throw failure;

    const linesByUser = new Map<string, WeeklyLine[]>();
    for (const task of tasks) {
      const match = classifyTaskName(task.name, week.week);
      if (match.kind === 'none') continue;
      if (match.kind === 'near') {
        warn(`Bỏ qua task ${task.id}: tên gần giống mẫu logwork nhưng không khớp mẫu`);
        continue;
      }
      const owners = task.assignees.map((a) => a.id).filter((id) => valid.has(id));
      if (owners.length === 0) continue;

      const markdown = task.markdown_description;
      if (markdown === undefined) {
        warn(`Bỏ qua task ${task.id}: phản hồi không có trường markdown_description`);
        continue;
      }
      if (markdown === null || markdown.trim() === '') continue;

      const parsed = parseDescription(markdown);
      if (parsed.days.length === 0) {
        warn(`Bỏ qua task ${task.id}: mô tả không có tiêu đề ngày đọc được`);
        continue;
      }
      if (parsed.invalidHeadings.length > 0 || parsed.days.some((d) => d.weekdayMismatch || d.unrecognized.length > 0)) {
        warn(`Task ${task.id} có dòng hoặc tiêu đề không đọc được, chỉ đếm các dòng đọc được`);
      }
      const lines = collectWeeklyLines(task.id, markdown, week);
      for (const owner of owners) linesByUser.set(owner, [...(linesByUser.get(owner) ?? []), ...lines]);
    }

    for (const [personnelId, clickUpId] of clickUpIdByPersonnel) {
      if (clickUpId !== null && valid.has(clickUpId)) result[personnelId] = countLatest(linesByUser.get(clickUpId) ?? []);
    }
    return result;
  }

  return { getDailyLogwork, getWeeklyTaskCounts };
}
