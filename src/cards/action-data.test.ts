import { describe, expect, test } from 'vitest';
import { parseActionData } from './action-data.js';

const samples: Record<string, { data: Record<string, unknown>; required: string }> = {
  punch: {
    data: { personnelId: 'TNM001', workDate: '2026-12-07', card: 'CHECK_IN', shift: 'Sáng', choice: 'confirm' },
    required: 'choice',
  },
  otPunch: { data: { personnelId: 'TNM001', requestId: 'REQ-1', punch: 'In' }, required: 'requestId' },
  lateReason: { data: { personnelId: 'TNM001', workDate: '2026-12-07', shift: 'Sáng', reason: 'kẹt xe' }, required: 'shift' },
  recheckLogwork: { data: { personnelId: 'TNM001', workDate: '2026-12-07' }, required: 'workDate' },
  explain: {
    data: {
      personnelId: 'TNM001',
      workDate: '2026-12-07',
      requestType: 'MISSING_PUNCH',
      shift: 'Chiều',
      reasonChoice: 'Quên bấm',
      note: '',
    },
    required: 'requestType',
  },
  decide: { data: { requestId: 'REQ-1', decision: 'approve', note: '', from: 'approval' }, required: 'decision' },
  lateNotice: { data: { workDate: '2026-12-08', shift: 'Sáng', reason: 'đi khám' }, required: 'workDate' },
  otRequest: { data: { workDate: '2026-12-12', start: '09:00', end: '12:00', reason: 'release' }, required: 'end' },
  proxy: {
    data: { mode: 'one', personnelId: 'TNM001', slot: 'inMorning', workDate: '2026-12-07', time: '08:00', reason: 'lỗi mạng' },
    required: 'slot',
  },
};

describe('parseActionData', () => {
  for (const [verb, { data, required }] of Object.entries(samples)) {
    test(`${verb}: nhận data mẫu`, () => {
      expect(parseActionData(verb, data)).toMatchObject({ ...data, verb });
    });

    test(`${verb}: thiếu ${required} thì null`, () => {
      const rest = { ...data };
      delete rest[required];
      expect(parseActionData(verb, rest)).toBeNull();
    });
  }

  test('ngày không tồn tại thì null', () => {
    expect(parseActionData('punch', { ...samples.punch!.data, workDate: '2026-02-30' })).toBeNull();
  });

  test('giờ sai định dạng thì null', () => {
    expect(parseActionData('proxy', { ...samples.proxy!.data, time: '8:00' })).toBeNull();
  });

  test('ô nhập thiếu thì coi là chuỗi rỗng', () => {
    const a = parseActionData('lateReason', { personnelId: 'TNM001', workDate: '2026-12-07', shift: 'Sáng' });
    expect(a).toMatchObject({ reason: '' });
  });

  test('explain không có ca và proxy không chọn người thì null', () => {
    const e = parseActionData('explain', { ...samples.explain!.data, requestType: 'NO_LOGWORK', shift: '' });
    expect(e).toMatchObject({ shift: null });
    const p = parseActionData('proxy', { ...samples.proxy!.data, mode: 'all', personnelId: '' });
    expect(p).toMatchObject({ personnelId: null });
  });

  test('verb lạ thì null', () => {
    expect(parseActionData('foo', {})).toBeNull();
  });

  test('data không phải object thì null', () => {
    expect(parseActionData('punch', 'abc')).toBeNull();
  });
});
