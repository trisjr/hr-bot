import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createPgRepos } from '../src/data/postgres/index.js';
import { openTestDatabase } from '../src/data/testing/pglite.js';
import { employee } from '../src/data/testing/repo-contract.js';
import { FakeClock } from '../src/shared/fakes/fake-clock.js';
import { createLoginService } from '../src/site/login-service.js';
import { runLoginLink } from './login-link.js';

const BASE = 'https://hr.example.com';

async function setup() {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const s = await createPgRepos({
    db: await openTestDatabase(),
    exportsDir: mkdtempSync(join(tmpdir(), 'hr-portal-login-link-')),
    baseUrl: BASE,
    clock,
  });
  await s.writer.upsertEmployee(employee);
  const login = createLoginService({
    store: s.loginStore,
    outbox: s.outbox,
    employees: s.repos.employees,
    clock,
    baseUrl: BASE,
    ownerEmail: 'owner@tenomad.com',
  });
  const out: string[] = [];
  const err: string[] = [];
  const d = { login, out: (x: string) => out.push(x), err: (x: string) => err.push(x) };
  return { s, login, out, err, d };
}

test('nhân viên Active: in URL dùng được đúng một lần', async () => {
  const { s, login, out, d } = await setup();
  expect(await runLoginLink([employee.email], d)).toBe(0);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatch(new RegExp(`^${BASE}/auth/verify\\?token=`));
  const token = new URL(out[0]!).searchParams.get('token')!;
  expect(await login.consume(token)).toBe(employee.email.toLowerCase());
  expect(await login.consume(token)).toBeNull();
  await s.db.close();
});

test('email lạ: mã 1, không in URL', async () => {
  const { s, out, err, d } = await setup();
  expect(await runLoginLink(['la@tenomad.com'], d)).toBe(1);
  expect(out).toEqual([]);
  expect(err.join('\n')).toContain('la@tenomad.com');
  await s.db.close();
});

test('không đối số: mã 2', async () => {
  const { s, out, err, d } = await setup();
  expect(await runLoginLink([], d)).toBe(2);
  expect(out).toEqual([]);
  expect(err).not.toEqual([]);
  await s.db.close();
});
