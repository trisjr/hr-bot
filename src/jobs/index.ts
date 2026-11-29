import type { JobDeps, Jobs } from './types.js';

export type { JobDeps, Jobs } from './types.js';

const NOT_IMPLEMENTED = () => Promise.reject(new Error('src/jobs chưa cài (khung P2)'));

/** Khung chữ ký cho `uat-qa`. Luồng 1 thay bằng bản cài thật, giữ nguyên chữ ký. */
export function createJobs(deps: JobDeps): Jobs {
  void deps;
  return {
    tick: NOT_IMPLEMENTED,
    bootstrap: NOT_IMPLEMENTED,
    rescanLeaves: NOT_IMPLEMENTED,
    start: () => {
      throw new Error('src/jobs chưa cài (khung P2)');
    },
    stop: NOT_IMPLEMENTED,
  };
}
