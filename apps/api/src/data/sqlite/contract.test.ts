import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { describeRepoContract } from '../testing/repo-contract.js';
import { createSqliteRepos } from './index.js';

describeRepoContract('SQLite', () => {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const exportsDir = join(mkdtempSync(join(tmpdir(), 'hr-bot-contract-')), 'exports');
  const { repos, outbox, writer } = createSqliteRepos({
    dbFile: ':memory:',
    exportsDir,
    baseUrl: 'https://hr.example.com',
    clock,
  });
  return Promise.resolve({
    clock,
    ...repos,
    readExport: (name) => {
      try {
        return new Uint8Array(readFileSync(join(exportsDir, name)));
      } catch {
        return undefined;
      }
    },
    markNotificationSent: (key) => outbox.markSent(key),
    seedEmployees: async (items) => {
      for (const e of items) await writer.upsertEmployee(e);
    },
    seedLeaves: async (items) => {
      for (const l of items) await writer.addLeave(l);
    },
    seedHolidays: async (items) => {
      for (const h of items) await writer.addHoliday(h);
    },
  });
});
