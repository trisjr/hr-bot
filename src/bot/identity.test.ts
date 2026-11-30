import { describe, expect, test } from 'vitest';
import { resolveActor } from './identity.js';
import { aadOf, makeTestDeps, vn } from './testing/fixtures.js';

const NOW = vn('2026-12-07', '07:00');

describe('resolveActor', () => {
  test('trả đúng Employee', async () => {
    const t = makeTestDeps(NOW);
    expect((await resolveActor(t.deps, aadOf('TNM001')))?.personnelId).toBe('TNM001');
  });

  test('HR đổi email trên SharePoint thì người khớp theo email mới', async () => {
    const t = makeTestDeps(NOW);
    await t.repos.botState.upsertConversation({
      aadObjectId: 'aad-z',
      upn: 'moi@tenomad.test',
      personnelId: null,
      conversationId: 'conv-z',
      reference: {},
    });
    expect(await resolveActor(t.deps, 'aad-z')).toBeNull();
    t.repos.employees.update(t.employee('TNM002').id, { email: 'MOI@tenomad.test' });
    expect((await resolveActor(t.deps, 'aad-z'))?.personnelId).toBe('TNM002');
  });

  test('người không active trả null', async () => {
    const t = makeTestDeps(NOW);
    t.repos.employees.update(t.employee('TNM001').id, { active: false });
    expect(await resolveActor(t.deps, aadOf('TNM001'))).toBeNull();
  });

  test('chưa có conversation trả null', async () => {
    const t = makeTestDeps(NOW);
    expect(await resolveActor(t.deps, 'aad-unknown')).toBeNull();
  });
});
