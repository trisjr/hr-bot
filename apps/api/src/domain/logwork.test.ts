import { describe, expect, it } from 'vitest';
import type { DailyLogwork } from '../shared/ports/logwork.js';
import type { LogworkStatusInput } from '../shared/ports/attendance-rules.js';
import { employee, leave, request } from './fixtures.js';
import { logworkStatusOf } from './logwork.js';

const daily = (status: DailyLogwork['status']): DailyLogwork => ({
  status,
  lines: [],
  error: status === 'Lỗi đọc' ? 'định dạng lạ' : null,
});

const status = (overrides: Partial<LogworkStatusInput> = {}) =>
  logworkStatusOf({ employee: employee(), daily: daily('Có'), leaves: [], requests: [], ...overrides });

describe('logworkStatusOf', () => {
  it('R38 Không áp dụng', () => {
    expect(status({ employee: employee({ logworkRequired: false }) })).toBe('Không áp dụng');
    expect(status({ employee: employee({ clickUpUserId: null }) })).toBe('Không áp dụng');
    expect(status({ leaves: [leave('Cả ngày', 'P')] })).toBe('Không áp dụng');
    expect(status({ leaves: [leave('Sáng', 'P'), leave('Chiều', 'Ô')] })).toBe('Không áp dụng');
    expect(status({ leaves: [leave('Sáng', 'P')] })).toBe('Có');
  });

  it('R38 Đã giải trình', () => {
    expect(status({ daily: daily('Không'), requests: [request('NO_LOGWORK', 'Đã duyệt')] })).toBe('Đã giải trình');
    expect(status({ daily: null, requests: [request('NO_LOGWORK', 'Đã duyệt')] })).toBe('Đã giải trình');
    expect(status({ daily: daily('Không'), requests: [request('NO_LOGWORK', 'Từ chối')] })).toBe('Không');
  });

  it('ngày thiếu logwork bị Reject giữ Không dù sau đó có dòng (#61)', () => {
    expect(status({ daily: daily('Có'), requests: [request('NO_LOGWORK', 'Từ chối')] })).toBe('Không');
  });

  it('R38 theo ClickUp', () => {
    expect(status({ daily: daily('Có') })).toBe('Có');
    expect(status({ daily: daily('Không') })).toBe('Không');
    expect(status({ daily: daily('Lỗi đọc') })).toBe('Lỗi đọc');
  });

  it('R38 chưa đọc', () => {
    expect(status({ daily: null })).toBe('Lỗi đọc');
  });
});
