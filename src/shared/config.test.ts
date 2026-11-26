import { describe, expect, test } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const valid = {
  APP_ENV: 'development',
  GO_LIVE_DATE: '2026-12-07',
  ADMIN_REPORT_CONVERSATION_ID: '19:admin@thread.v2',
  ENTRA_TENANT_ID: 'tenant',
  ENTRA_CLIENT_ID: 'client',
  ENTRA_CLIENT_SECRET: 'secret',
  SHAREPOINT_SITE_ID: 'site',
  CLICKUP_API_TOKEN: 'token',
  CLICKUP_TEAM_ID: 'team',
};

function errorOf(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (e) {
    if (e instanceof ConfigError) return e;
    throw e;
  }
  throw new Error('loadConfig không ném lỗi');
}

describe('loadConfig', () => {
  test('env hợp lệ dùng giá trị mặc định cho giờ ca', () => {
    const c = loadConfig(valid);
    expect(c.shifts.morning.start).toBe('08:00');
    expect(c.shifts.afternoon.end).toBe('17:30');
    expect(c.shifts.onTimeWindowMinutes).toBe(15);
    expect(c.port).toBe(3978);
    expect(c.devClockStart).toBeNull();
    expect(c.reports.ceoConversationId).toBeNull();
  });

  test('thiếu biến bắt buộc thì báo đủ tên biến', () => {
    const e = errorOf({ ...valid, ENTRA_CLIENT_SECRET: undefined, GO_LIVE_DATE: undefined });
    expect(e.variables).toEqual(expect.arrayContaining(['ENTRA_CLIENT_SECRET', 'GO_LIVE_DATE']));
    expect(e.message).toContain('ENTRA_CLIENT_SECRET');
    expect(e.message).toContain('GO_LIVE_DATE');
  });

  test('giờ sai định dạng', () => {
    expect(errorOf({ ...valid, SHIFT_MORNING_START: '8h' }).variables).toEqual(['SHIFT_MORNING_START']);
  });

  test('mốc ca không tăng dần', () => {
    expect(errorOf({ ...valid, SHIFT_MORNING_END: '14:00' }).variables).toContain('SHIFT_MORNING_END');
  });

  test('production không được đặt DEV_CLOCK_START', () => {
    const e = errorOf({ ...valid, APP_ENV: 'production', DEV_CLOCK_START: '2026-12-07T07:55:00+07:00' });
    expect(e.variables).toEqual(['DEV_CLOCK_START']);
  });

  test('DEV_CLOCK_START ở dev được đọc đúng múi giờ', () => {
    const c = loadConfig({ ...valid, DEV_CLOCK_START: '2026-12-07T07:55:00+07:00' });
    expect(c.devClockStart?.toISOString()).toBe('2026-12-07T00:55:00.000Z');
  });

  test('DEV_CLOCK_START rỗng coi như không đặt', () => {
    expect(loadConfig({ ...valid, DEV_CLOCK_START: '' }).devClockStart).toBeNull();
  });

  test('DEV_CLOCK_START thiếu múi giờ bị từ chối', () => {
    expect(errorOf({ ...valid, DEV_CLOCK_START: '2026-12-07T07:55:00' }).variables).toEqual([
      'DEV_CLOCK_START',
    ]);
  });

  test.each(['2026-12-07T25:00+07:00', '2026-02-30T07:55:00+07:00', '2026-12-07T07:60:00Z', '2026-12-07T07:55:00+15:00'])(
    'DEV_CLOCK_START không có thật bị từ chối: %s',
    (value) => {
      expect(errorOf({ ...valid, DEV_CLOCK_START: value }).variables).toEqual(['DEV_CLOCK_START']);
    },
  );
});
