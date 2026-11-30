// Chỉ test dùng: dựng các instance `BotDeps` của stress trên SharePoint giả (`fake-site`).
import type { BotDeps } from '../../src/bot/deps.js';
import { SHIFTS } from '../../src/bot/testing/fixtures.js';
import { createSharePointRepos } from '../../src/data/index.js';
import type { FakeGraphOptions } from '../../src/data/graph/fake-graph.js';
import { fakeSite, graphOver, SITE_ID } from '../../src/data/testing/fake-site.js';
import { parseLocalDate } from '../../src/shared/time.js';
import { stressDeps, stressIdentities } from './stress.js';

export const FAKE_WORK_DATE = parseLocalDate('2026-12-08'); // Thứ 3

/**
 * `instances` > 1: mỗi instance có GraphClient và repo (hàng đợi trong bộ nhớ) riêng, cùng ghi vào một site, như nhiều
 * process. `wrapFetch` để chèn lỗi vào đường gửi request (ví dụ bỏ `If-Match`).
 */
export async function fakeStressWorld(
  o: FakeGraphOptions & {
    instances?: number;
    wrapFetch?: (f: typeof globalThis.fetch) => typeof globalThis.fetch;
  } = {},
) {
  const site = await fakeSite(o);
  const shared = await stressIdentities(site.clock, parseLocalDate('2026-01-01'));
  const lines: string[] = [];
  const logger: BotDeps['logger'] = {
    info: (msg, meta) => lines.push(`INFO ${msg} ${JSON.stringify(meta ?? {})}`),
    error: (msg, meta) => lines.push(`ERROR ${msg} ${JSON.stringify(meta ?? {})}`),
  };
  const fetch = o.wrapFetch ? o.wrapFetch(site.fake.fetch) : site.fake.fetch;
  const instances = await Promise.all(
    Array.from({ length: o.instances ?? 1 }, async () => {
      const repos = await createSharePointRepos({
        graph: graphOver(fetch, site.clock).graph,
        siteId: SITE_ID,
        clock: site.clock,
        warn: (m) => lines.push(`WARN ${m}`),
      });
      return stressDeps(repos, shared, {
        clock: site.clock,
        logger,
        config: {
          shifts: SHIFTS,
          goLiveDate: parseLocalDate('2026-12-07'),
          site: { baseUrl: 'https://stress.example.com', sessionSecret: 'stress-session-secret-0123456789abcd' },
          ownerEmail: 'owner@tenomad.test',
        },
      });
    }),
  );
  return { site, instances, lines };
}

export const statusCount = (site: { fake: { requests: { status: number }[] } }, status: number) =>
  site.fake.requests.filter((r) => r.status === status).length;
