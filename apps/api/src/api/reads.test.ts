import type {
  AdminEmployeeOptionDto,
  ApprovalListDto,
  ApprovalViewDto,
  ReportDto,
  TodayDto,
  ViewDto,
} from '@hr-bot/contract';
import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../bot/punches.js';
import { FIXTURE_EMPLOYEES, OWNER_EMAIL, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import type { AttendanceRecord } from '../shared/model/attendance.js';
import type { HrRequest } from '../shared/model/request.js';
import { parseLocalDate } from '../shared/time.js';
import { sessionCookie, testAuth } from '../site/testing.js';
import { createApi } from './app.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const MEMBER = 'tnm001@tenomad.test';
const MEMBER_C = 'tnm003@tenomad.test';
const HEAD = 'tnm010@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';
const CEO = 'tnm030@tenomad.test';
const STRANGER = 'la@tenomad.test';

function setup(at = '09:00') {
  const h = createHarness({ now: vn(DAY, at), employees: FIXTURE_EMPLOYEES, ownerEmail: OWNER_EMAIL });
  const deps = h.siteDeps;
  const app = createApi(deps, testAuth(MEMBER));
  const get = async (path: string, upn = MEMBER) =>
    app.request(path, { headers: { Cookie: await sessionCookie(deps, upn) } });
  const seed = (id: string, patch: Partial<AttendanceRecord>) => {
    const base = emptyRecord(h.people.find((p) => p.personnelId === id)!, D);
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  const seedMissingOut = () =>
    seed('TNM001', { inMorning: vn(DAY, '08:00'), inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
  const newRequest = (patch: Partial<Omit<HrRequest, 'requestId' | 'createdAt'>> = {}) =>
    h.repos.requests.create({
      type: 'MISSING_PUNCH',
      personnelId: 'TNM001',
      workDate: D,
      shift: 'Sáng',
      reason: 'Quên bấm',
      note: null,
      preNotified: false,
      status: 'Chờ duyệt',
      approver: 'TNM010',
      decidedBy: null,
      decidedAt: null,
      submitDeadline: null,
      otStart: null,
      otEnd: null,
      ...patch,
    });
  return { h, get, seed, seedMissingOut, newRequest };
}

const SANG = encodeURIComponent('Sáng');
const EXPLAIN = `/api/explanations/${DAY}/MISSING_PUNCH/${SANG}`;

describe('mọi route đọc yêu cầu phiên', () => {
  test.each([
    '/api/today',
    EXPLAIN,
    '/api/approvals',
    '/api/approvals/x',
    `/api/reports/ngay/${DAY}`,
    '/api/admin/employees',
  ])('%s không có phiên: 401', async (path) => {
    const { h } = setup();
    const app = createApi(h.siteDeps, testAuth(MEMBER));
    expect((await app.request(path)).status).toBe(401);
  });
});

describe('GET /api/today', () => {
  test('TNM001 lúc 09:00: bốn khối chấm công, check-in sáng đang mở', async () => {
    const { get } = setup();
    const res = await get('/api/today');
    expect(res.status).toBe(200);
    const today = (await res.json()) as TodayDto;
    expect(today.punches.map((p) => p.view.kind)).toEqual(['checkIn', 'checkOut', 'checkIn', 'checkOut']);
    const first = today.punches[0]!.view;
    expect(first.kind === 'checkIn' && first.view).toMatchObject({
      personnelId: 'TNM001',
      workDate: DAY,
      shift: 'Sáng',
      state: { kind: 'open' },
    });
    expect(today.todo).toEqual([]);
    expect(today.pendingCount).toBe(0);
  });

  test('opensAt: khung chưa mở có giờ mở, khung đang mở thì null', async () => {
    const opens = async (at: string) => {
      const { get } = setup(at);
      const today = (await (await get('/api/today')).json()) as TodayDto;
      return today.punches.map((p) => p.opensAt);
    };
    // 07:50: Check-in sáng chưa mở (08:00); các khung còn lại cũng chưa mở.
    expect(await opens('07:50')).toEqual([
      vn(DAY, '08:00').toISOString(),
      vn(DAY, '12:00').toISOString(),
      vn(DAY, '13:30').toISOString(),
      vn(DAY, '17:30').toISOString(),
    ]);
    // 08:05: Check-in sáng đã mở -> null; các khung sau vẫn chưa mở.
    expect(await opens('08:05')).toEqual([
      null,
      vn(DAY, '12:00').toISOString(),
      vn(DAY, '13:30').toISOString(),
      vn(DAY, '17:30').toISOString(),
    ]);
    // 09:00: như 08:05.
    expect((await opens('09:00'))[0]).toBeNull();
  });

  test('Head có đơn chờ: pendingCount 1; Member không thấy đơn đó', async () => {
    const { get, newRequest } = setup();
    await newRequest();
    expect(((await (await get('/api/today', HEAD)).json()) as TodayDto).pendingCount).toBe(1);
    expect(((await (await get('/api/today')).json()) as TodayDto).pendingCount).toBe(0);
  });

  test('18:05 ca sáng Chờ giải trình: việc cần làm có link giải trình', async () => {
    const { get, seed } = setup('18:05');
    await seed('TNM001', { shift1Status: 'Chờ giải trình', inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    const today = (await (await get('/api/today')).json()) as TodayDto;
    expect(today.todo).toEqual([
      { text: 'Giải trình thiếu mốc ca sáng 07/12, hạn 10:00 08/12', href: `/giai-trinh/${DAY}/MISSING_PUNCH/${SANG}` },
    ]);
  });

  test('người không nhận ra (owner, UPN lạ): trang trống, không lỗi', async () => {
    const { get } = setup();
    for (const upn of [OWNER_EMAIL, STRANGER]) {
      const res = await get('/api/today', upn);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ punches: [], todo: [], pendingCount: 0 });
    }
  });

  test('không lộ trường nhân viên ngoài hợp đồng', async () => {
    const { get } = setup();
    const text = await (await get('/api/today')).text();
    expect(text).not.toContain('@tenomad.test');
    expect(text).not.toContain('clickUp');
  });
});

describe('GET /api/explanations/:date/:type/:shift?', () => {
  test('thiếu Out sáng: view giải trình mở, cho chính người xem', async () => {
    const { get, seedMissingOut } = setup('18:05');
    await seedMissingOut();
    const res = await get(EXPLAIN);
    expect(res.status).toBe(200);
    const dto = (await res.json()) as ViewDto;
    expect(dto.kind).toBe('explanation');
    expect(dto.kind === 'explanation' && dto.view).toMatchObject({
      personnelId: 'TNM001',
      workDate: DAY,
      requestType: 'MISSING_PUNCH',
      shift: 'Sáng',
      state: { kind: 'open' },
    });
    expect(dto.kind === 'explanation' && dto.view.deadline).toBe(vn('2026-12-08', '10:00').toISOString());
  });

  test('NO_LOGWORK không cần ca', async () => {
    const { get } = setup('18:05');
    const res = await get(`/api/explanations/${DAY}/NO_LOGWORK`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as ViewDto).kind).toBe('explanation');
  });

  test('tham số sai: 404 JSON', async () => {
    const { get } = setup('18:05');
    const bad = [
      `/api/explanations/${DAY}/NO_LOGWORK/${SANG}`,
      `/api/explanations/${DAY}/MISSING_PUNCH`,
      `/api/explanations/${DAY}/MISSING_PUNCH/Toi`,
      `/api/explanations/${DAY}/OT/${SANG}`,
      '/api/explanations/2026-13-40/NO_LOGWORK',
      '/api/explanations/hom-nay/NO_LOGWORK',
    ];
    for (const path of bad) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
  });

  test('trước 18:00: view thông báo, không phải form', async () => {
    const { get } = setup('17:59');
    const dto = (await (await get(EXPLAIN)).json()) as ViewDto;
    expect(dto).toEqual({ kind: 'notice', title: expect.any(String) as string, lines: ['Giải trình mở lúc 18:00 ngày 07/12/2026.'] });
  });

  test('UPN lạ: 403 JSON', async () => {
    const { get } = setup('18:05');
    const res = await get(EXPLAIN, STRANGER);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: expect.any(String) as string });
  });
});

describe('GET /api/approvals', () => {
  test('Head thấy đơn Unit mình, đúng các trường hợp đồng, không lộ email', async () => {
    const { get, newRequest } = setup();
    const request = await newRequest();
    const res = await get('/api/approvals', HEAD);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ApprovalListDto;
    expect(body).toEqual({
      items: [
        { requestId: request.requestId, requesterName: 'Nguyễn Văn A', type: 'MISSING_PUNCH', date: DAY, shift: 'Sáng' },
      ],
    });
    expect(JSON.stringify(body)).not.toContain('@');
  });

  test('Head không thấy đơn Unit khác; Admin thấy cả; Member rỗng', async () => {
    const { get, newRequest } = setup();
    await newRequest();
    await newRequest({ personnelId: 'TNM003', approver: 'TNM011' });
    const heads = (await (await get('/api/approvals', HEAD)).json()) as ApprovalListDto;
    expect(heads.items.map((i) => i.requesterName)).toEqual(['Nguyễn Văn A']);
    const admin = (await (await get('/api/approvals', ADMIN)).json()) as ApprovalListDto;
    expect(admin.items.map((i) => i.requesterName).sort()).toEqual(['Lê Văn C', 'Nguyễn Văn A']);
    expect(await (await get('/api/approvals')).json()).toEqual({ items: [] });
  });

  test('người không nhận ra: danh sách rỗng', async () => {
    const { get } = setup();
    expect(await (await get('/api/approvals', STRANGER)).json()).toEqual({ items: [] });
  });
});

describe('GET /api/approvals/:id', () => {
  test('Head duyệt được: view approval pending, requester chỉ 3 trường', async () => {
    const { get, newRequest } = setup();
    const request = await newRequest();
    const res = await get(`/api/approvals/${encodeURIComponent(request.requestId)}`, HEAD);
    expect(res.status).toBe(200);
    const dto = (await res.json()) as ViewDto;
    expect(dto.kind).toBe('approval');
    const view = (dto as { view: ApprovalViewDto }).view;
    expect(view.state.kind).toBe('pending');
    expect(view.request.requestId).toBe(request.requestId);
    expect(view.requester).toEqual({ personnelId: 'TNM001', fullName: 'Nguyễn Văn A', unit: 'Ocean' });
    expect(JSON.stringify(dto)).not.toContain('@tenomad.test');
  });

  test('người nộp tự xem đơn đang chờ: forbidden (không có nút duyệt)', async () => {
    const { get, newRequest } = setup();
    const request = await newRequest();
    const dto = (await (await get(`/api/approvals/${encodeURIComponent(request.requestId)}`)).json()) as ViewDto;
    expect(dto.kind === 'approval' && dto.view.state).toEqual({ kind: 'forbidden' });
  });

  test('id không tồn tại: 404 JSON', async () => {
    const { get } = setup();
    const res = await get('/api/approvals/khong-co', HEAD);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: expect.any(String) as string });
  });

  test('người không phải người duyệt lẫn người nộp, hoặc không nhận ra: 404', async () => {
    const { get, newRequest } = setup();
    const request = await newRequest();
    const path = `/api/approvals/${encodeURIComponent(request.requestId)}`;
    expect((await get(path, MEMBER_C)).status).toBe(404);
    expect((await get(path, STRANGER)).status).toBe(404);
  });
});

describe('GET /api/reports/:period/:date', () => {
  test('Admin: báo cáo ngày và tuần có title và sections', async () => {
    const { get } = setup('18:05');
    for (const path of [`/api/reports/ngay/${DAY}`, `/api/reports/tuan/${DAY}`]) {
      const res = await get(path, ADMIN);
      expect(res.status, path).toBe(200);
      const report = (await res.json()) as ReportDto;
      expect(report.title).toEqual(expect.any(String));
      expect(report.sections.length).toBeGreaterThan(0);
    }
  });

  test('Head và CEO xem được; owner xem như Admin', async () => {
    const { get } = setup('18:05');
    for (const upn of [HEAD, CEO, OWNER_EMAIL]) {
      expect((await get(`/api/reports/ngay/${DAY}`, upn)).status, upn).toBe(200);
    }
  });

  test('Member, người lạ: 403 JSON', async () => {
    const { get } = setup('18:05');
    for (const upn of [MEMBER, STRANGER]) {
      const res = await get(`/api/reports/ngay/${DAY}`, upn);
      expect(res.status, upn).toBe(403);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
    expect((await get(`/api/reports/tuan/${DAY}`)).status).toBe(403);
  });

  test('ngày sai định dạng hoặc period lạ: 404', async () => {
    const { get } = setup('18:05');
    for (const path of ['/api/reports/ngay/2026-13-40', '/api/reports/ngay/hom-nay', `/api/reports/thang/${DAY}`]) {
      const res = await get(path, ADMIN);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
  });

  test('404 đứng trước 403: Member gọi ngày sai vẫn 404', async () => {
    const { get } = setup('18:05');
    expect((await get('/api/reports/ngay/2026-13-40')).status).toBe(404);
  });
});

describe('GET /api/admin/employees', () => {
  test('Admin: danh sách chấm hộ, chỉ personnelId và label, sắp theo mã, bỏ người không chấm công', async () => {
    const { get } = setup();
    const res = await get('/api/admin/employees', ADMIN);
    expect(res.status).toBe(200);
    const list = (await res.json()) as AdminEmployeeOptionDto[];
    expect(list.map((e) => e.personnelId)).toEqual([
      'TNM001',
      'TNM002',
      'TNM003',
      'TNM010',
      'TNM011',
      'TNM012',
      'TNM020',
      'TNM021',
    ]);
    expect(list[0]).toEqual({ personnelId: 'TNM001', label: 'TNM001 - Nguyễn Văn A (Ocean)' });
    expect(list[1]).toEqual({ personnelId: 'TNM002', label: 'TNM002 - Trần Thị B' });
    for (const e of list) expect(Object.keys(e).sort()).toEqual(['label', 'personnelId']);
    expect(JSON.stringify(list)).not.toContain('@');
  });

  test('Member, Head, CEO, owner, người lạ: 403 JSON', async () => {
    const { get } = setup();
    for (const upn of [MEMBER, HEAD, CEO, OWNER_EMAIL, STRANGER]) {
      const res = await get('/api/admin/employees', upn);
      expect(res.status, upn).toBe(403);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
  });
});
