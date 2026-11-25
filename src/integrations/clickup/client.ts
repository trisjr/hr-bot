import { z } from 'zod';
import type { Clock } from '../../shared/ports/clock.js';
import { LogworkReadError } from './errors.js';
import type { RequestScheduler } from './scheduler.js';

const idSchema = z.union([z.string(), z.number()]).transform((v) => String(v));

const taskSchema = z.object({
  id: idSchema,
  name: z.string(),
  assignees: z.array(z.object({ id: idSchema })).default([]),
  markdown_description: z.string().nullable().optional(),
});

const pageSchema = z.object({ tasks: z.array(taskSchema) });

/** Task thô của ClickUp. Không ra khỏi thư mục này. */
export type RawTask = z.infer<typeof taskSchema>;

export interface ClickUpClientOptions {
  apiToken: string;
  teamId: string;
  fetch: typeof fetch;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  scheduler: RequestScheduler;
  /** Mặc định `https://api.clickup.com/api/v2`. */
  baseUrl?: string;
  /** Số lần thử lại cho 429. Mặc định 3. */
  maxRetries?: number;
}

export interface ListTasksResult {
  tasks: RawTask[];
  failure: LogworkReadError | null;
}

export interface ClickUpClient {
  /** Không bao giờ reject: lỗi nằm ở `failure`, kèm các task đã lấy được. */
  listAssignedTasks: (query: { assigneeIds: string[]; updatedAfter: Date; deadlineAt: number }) => Promise<ListTasksResult>;
}

const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const MAX_RATE_LIMIT_WAIT_MS = 65_000;
const TRANSIENT_RETRIES = 2;

interface RawResponse {
  status: number;
  rateLimitReset: string | null;
  text: string;
}

export function createClickUpClient(opts: ClickUpClientOptions): ClickUpClient {
  const baseUrl = (opts.baseUrl ?? 'https://api.clickup.com/api/v2').replace(/\/+$/, '');
  const maxRetries = opts.maxRetries ?? 3;
  const now = () => opts.clock.now().getTime();

  function pageUrl(query: { assigneeIds: string[]; updatedAfter: Date }, page: number): string {
    const params = new URLSearchParams();
    for (const id of query.assigneeIds) params.append('assignees[]', id);
    params.set('include_closed', 'true');
    params.set('subtasks', 'true');
    params.set('include_markdown_description', 'true');
    params.set('order_by', 'updated');
    params.set('date_updated_gt', String(query.updatedAfter.getTime()));
    params.set('page', String(page));
    return `${baseUrl}/team/${encodeURIComponent(opts.teamId)}/task?${params.toString()}`;
  }

  async function fetchOnce(url: string, deadlineAt: number): Promise<RawResponse> {
    return opts.scheduler.run(
      async () => {
        const res = await opts.fetch(url, {
          method: 'GET',
          headers: { Authorization: opts.apiToken, Accept: 'application/json' },
        });
        return { status: res.status, rateLimitReset: res.headers.get('X-RateLimit-Reset'), text: await res.text() };
      },
      { deadlineAt },
    );
  }

  async function backoff(ms: number, deadlineAt: number): Promise<void> {
    if (now() + ms > deadlineAt) throw new LogworkReadError('timeout', 'Quá hạn chót khi chờ thử lại ClickUp');
    await opts.sleep(ms);
  }

  /** Một trang, có thử lại. Ném `LogworkReadError` khi hết cách. */
  async function fetchPage(url: string, deadlineAt: number): Promise<RawTask[]> {
    let rateLimited = 0;
    let transient = 0;
    for (;;) {
      let res: RawResponse;
      try {
        res = await fetchOnce(url, deadlineAt);
      } catch (e) {
        if (e instanceof LogworkReadError) throw e;
        if (transient < TRANSIENT_RETRIES) {
          transient += 1;
          await backoff(1000 * 2 ** (transient - 1), deadlineAt);
          continue;
        }
        throw new LogworkReadError('network', 'Lỗi mạng khi gọi ClickUp');
      }

      if (res.status === 429) {
        if (rateLimited >= maxRetries) throw new LogworkReadError('http', 'ClickUp trả HTTP 429 (quá giới hạn request)', 429);
        const resetSec = Number(res.rateLimitReset);
        const waitMs =
          res.rateLimitReset !== null && res.rateLimitReset.trim() !== '' && Number.isFinite(resetSec)
            ? Math.min(Math.max(resetSec * 1000 - now(), 0), MAX_RATE_LIMIT_WAIT_MS)
            : 2000 * 2 ** rateLimited;
        rateLimited += 1;
        const resumeAt = now() + waitMs;
        if (resumeAt > deadlineAt) throw new LogworkReadError('timeout', 'Quá hạn chót khi chờ ClickUp hết giới hạn request');
        opts.scheduler.pauseUntil(resumeAt);
        continue;
      }

      if (res.status >= 500) {
        if (transient < TRANSIENT_RETRIES) {
          transient += 1;
          await backoff(1000 * 2 ** (transient - 1), deadlineAt);
          continue;
        }
        throw new LogworkReadError('http', `ClickUp trả HTTP ${res.status}`, res.status);
      }

      if (res.status < 200 || res.status >= 300) {
        throw new LogworkReadError('http', `ClickUp trả HTTP ${res.status}`, res.status);
      }

      let json: unknown;
      try {
        json = JSON.parse(res.text);
      } catch {
        throw new LogworkReadError('shape', 'Phản hồi ClickUp không phải JSON');
      }
      const parsed = pageSchema.safeParse(json);
      if (!parsed.success) throw new LogworkReadError('shape', 'Phản hồi ClickUp sai hình dạng (không có danh sách tasks)');
      return parsed.data.tasks;
    }
  }

  return {
    async listAssignedTasks(query) {
      const tasks: RawTask[] = [];
      try {
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const batch = await fetchPage(pageUrl(query, page), query.deadlineAt);
          tasks.push(...batch);
          if (batch.length < PAGE_SIZE) return { tasks, failure: null };
        }
        return {
          tasks,
          failure: new LogworkReadError('shape', `Truy vấn ClickUp vượt ${MAX_PAGES} trang, kết quả có thể thiếu`),
        };
      } catch (e) {
        const failure = e instanceof LogworkReadError ? e : new LogworkReadError('network', 'Lỗi không xác định khi gọi ClickUp');
        return { tasks, failure };
      }
    },
  };
}
