import { describe, expect, test } from 'vitest';
import { ConfigError, loadConfig } from './config.js';

const valid = {
  APP_ENV: 'development',
  GO_LIVE_DATE: '2026-12-07',
  SITE_BASE_URL: 'https://hr.example.com',
  SESSION_SECRET: 's'.repeat(32),
  OWNER_EMAIL: 'owner@tenomad.com',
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
    expect(c.site).toEqual({ baseUrl: 'https://hr.example.com', sessionSecret: 's'.repeat(32) });
    expect(c.ownerEmail).toBe('owner@tenomad.com');
  });

  test('thiếu cả 3 biến site và owner thì báo đủ tên', () => {
    const e = errorOf({ ...valid, SITE_BASE_URL: undefined, SESSION_SECRET: undefined, OWNER_EMAIL: undefined });
    expect(e.variables).toEqual(['SITE_BASE_URL', 'SESSION_SECRET', 'OWNER_EMAIL']);
  });

  test('SESSION_SECRET 31 ký tự bị từ chối, 32 ký tự hợp lệ', () => {
    expect(errorOf({ ...valid, SESSION_SECRET: 's'.repeat(31) }).variables).toEqual(['SESSION_SECRET']);
    expect(loadConfig({ ...valid, SESSION_SECRET: 's'.repeat(32) }).site.sessionSecret).toHaveLength(32);
  });

  test('SITE_BASE_URL bỏ dấu / ở cuối', () => {
    expect(loadConfig({ ...valid, SITE_BASE_URL: 'https://hr.example.com//' }).site.baseUrl).toBe('https://hr.example.com');
  });

  test('SITE_BASE_URL chuẩn hoá về origin (scheme và host viết thường)', () => {
    expect(loadConfig({ ...valid, SITE_BASE_URL: 'HTTPS://Hr.Example.com' }).site.baseUrl).toBe('https://hr.example.com');
  });

  test.each(['https://hr.example.com/app', 'https://hr.example.com/?x=1', 'https://hr.example.com/#top', 'https://hr.example.com?x=1'])(
    'SITE_BASE_URL có path, query hoặc hash bị từ chối: %s',
    (value) => {
      expect(errorOf({ ...valid, SITE_BASE_URL: value }).variables).toEqual(['SITE_BASE_URL']);
    },
  );

  test.each(['hr.example.com', 'ftp://hr.example.com', 'not a url'])('SITE_BASE_URL không phải URL http(s) bị từ chối: %s', (value) => {
    expect(errorOf({ ...valid, SITE_BASE_URL: value }).variables).toEqual(['SITE_BASE_URL']);
  });

  test('production bắt buộc SITE_BASE_URL dùng https, development được dùng http', () => {
    const e = errorOf({ ...valid, APP_ENV: 'production', SITE_BASE_URL: 'http://hr.example.com' });
    expect(e.variables).toEqual(['SITE_BASE_URL']);
    expect(loadConfig({ ...valid, APP_ENV: 'production' }).appEnv).toBe('production');
    expect(loadConfig({ ...valid, SITE_BASE_URL: 'http://localhost:3978' }).site.baseUrl).toBe('http://localhost:3978');
  });

  test('OWNER_EMAIL sai định dạng bị từ chối', () => {
    expect(errorOf({ ...valid, OWNER_EMAIL: 'owner' }).variables).toEqual(['OWNER_EMAIL']);
  });

  test('ADMIN_REPORT_CONVERSATION_ID không còn bắt buộc', () => {
    expect(() => loadConfig({ ...valid, ADMIN_REPORT_CONVERSATION_ID: undefined })).not.toThrow();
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
