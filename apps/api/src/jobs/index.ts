import { createScheduler } from './scheduler.js';
import type { JobDeps, Jobs } from './types.js';

export type { JobDeps, Jobs } from './types.js';
export { createRepoCache, type RepoCache } from './cache.js';

/**
 * Lịch chạy trong process (plan P2 mục 3). `deps.cards` phải là `LoggingCardSender`: nhật ký thẻ là nguồn
 * chống gửi trùng và gửi bù.
 */
export function createJobs(deps: JobDeps): Jobs {
  return createScheduler(deps);
}
