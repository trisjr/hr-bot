import { describe, expect, test } from 'vitest';
import { asConversationType, handleInstall, resolveActor } from './identity.js';
import { aadOf, makeTestDeps, vn } from './testing/fixtures.js';

const NOW = vn('2026-12-07', '07:00');

describe('handleInstall', () => {
  test('cài app 1-1: lưu conversation kèm PersonnelID, khớp email không phân biệt hoa thường', async () => {
    const t = makeTestDeps(NOW);
    await handleInstall(t.deps, {
      conversationType: 'personal',
      conversationId: 'conv-new',
      aadObjectId: 'aad-new',
      upn: 'TNM003@Tenomad.Test',
      reference: { ref: 1 },
    });
    expect(await t.repos.botState.getConversation('aad-new')).toMatchObject({
      upn: 'TNM003@Tenomad.Test',
      personnelId: 'TNM003',
      conversationId: 'conv-new',
      reference: { ref: 1 },
    });
    expect(t.logger.lines.some((l) => l.includes('Đã lưu conversation'))).toBe(true);
  });

  test('UPN không khớp ai: lưu với personnelId null', async () => {
    const t = makeTestDeps(NOW);
    await handleInstall(t.deps, {
      conversationType: 'personal',
      conversationId: 'conv-x',
      aadObjectId: 'aad-x',
      upn: 'la@tenomad.test',
      reference: {},
    });
    expect(await t.repos.botState.getConversation('aad-x')).toMatchObject({ personnelId: null });
  });

  test('group chat: không lưu, log có conversationId', async () => {
    const t = makeTestDeps(NOW);
    const before = (await t.repos.botState.listConversations()).length;
    await handleInstall(t.deps, {
      conversationType: 'groupChat',
      conversationId: '19:admin-group@thread.v2',
      aadObjectId: 'aad-TNM020',
      upn: 'tnm020@tenomad.test',
      reference: {},
    });
    expect(await t.repos.botState.listConversations()).toHaveLength(before);
    expect(t.logger.lines.some((l) => l.includes('19:admin-group@thread.v2'))).toBe(true);
  });

  test('1-1 mà không có UPN: không lưu, log lỗi', async () => {
    const t = makeTestDeps(NOW);
    await handleInstall(t.deps, {
      conversationType: 'personal',
      conversationId: 'conv-y',
      aadObjectId: 'aad-y',
      upn: null,
      reference: {},
    });
    expect(await t.repos.botState.getConversation('aad-y')).toBeNull();
    expect(t.logger.lines.some((l) => l.startsWith('ERROR'))).toBe(true);
  });
});

describe('asConversationType', () => {
  test('giữ nguyên 3 loại Teams gửi', () => {
    expect(asConversationType('personal')).toBe('personal');
    expect(asConversationType('groupChat')).toBe('groupChat');
    expect(asConversationType('channel')).toBe('channel');
  });

  test.each([undefined, '', 'Personal', 'meeting'])('loại hội thoại %j: không coi là chat 1-1', (raw) => {
    expect(asConversationType(raw)).not.toBe('personal');
  });

  test('cài app không rõ loại hội thoại: chỉ ghi log, không lưu như chat 1-1', async () => {
    const t = makeTestDeps(NOW);
    const before = (await t.repos.botState.listConversations()).length;
    await handleInstall(t.deps, {
      conversationType: asConversationType(undefined),
      conversationId: '19:la@thread.v2',
      aadObjectId: 'aad-TNM001',
      upn: 'tnm001@tenomad.test',
      reference: { ref: 'group' },
    });
    expect(await t.repos.botState.listConversations()).toHaveLength(before);
    expect((await t.repos.botState.getConversation('aad-TNM001'))?.conversationId).toBe('conv-TNM001');
    expect(t.logger.lines.some((l) => l.startsWith('INFO Bot được thêm vào hội thoại') && l.includes('19:la@thread.v2'))).toBe(true);
  });
});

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
