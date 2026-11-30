import { describe, expect, test } from 'vitest';
import { employeeByUpn } from './identity.js';
import { makeTestDeps, vn } from './testing/fixtures.js';

const NOW = vn('2026-12-07', '07:00');

describe('employeeByUpn', () => {
  test('khớp Email không phân biệt hoa thường', async () => {
    const t = makeTestDeps(NOW);
    const email = t.employee('TNM001').email;
    expect((await employeeByUpn(t.deps, email.toUpperCase()))?.personnelId).toBe('TNM001');
    expect((await employeeByUpn(t.deps, ` ${email} `))?.personnelId).toBe('TNM001');
  });

  test('HR đổi email trên SharePoint thì người khớp theo email mới, email cũ không còn khớp', async () => {
    const t = makeTestDeps(NOW);
    const old = t.employee('TNM002').email;
    t.repos.employees.update(t.employee('TNM002').id, { email: 'MOI@tenomad.test' });
    expect((await employeeByUpn(t.deps, 'moi@tenomad.test'))?.personnelId).toBe('TNM002');
    expect(await employeeByUpn(t.deps, old)).toBeNull();
  });

  test('người không active trả null', async () => {
    const t = makeTestDeps(NOW);
    t.repos.employees.update(t.employee('TNM001').id, { active: false });
    expect(await employeeByUpn(t.deps, t.employee('TNM001').email)).toBeNull();
  });

  test('UPN lạ trả null', async () => {
    const t = makeTestDeps(NOW);
    expect(await employeeByUpn(t.deps, 'la@tenomad.test')).toBeNull();
  });
});
