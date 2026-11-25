import { describe, expect, test } from 'vitest';
import { parseCommand } from './parse.js';

describe('parseCommand', () => {
  test("'/baomuon' và 'baomuon' đều cho tên baomuon", () => {
    expect(parseCommand('/baomuon')).toEqual({ name: 'baomuon', args: '' });
    expect(parseCommand('baomuon')).toEqual({ name: 'baomuon', args: '' });
  });

  test('bỏ mention, không phân biệt hoa thường, giữ tham số', () => {
    expect(parseCommand('<at>HR Bot</at> /XuatCong 11/2026')).toEqual({ name: 'xuatcong', args: '11/2026' });
  });

  test('text lạ thì null', () => {
    expect(parseCommand('xin chào')).toBeNull();
    expect(parseCommand('')).toBeNull();
    expect(parseCommand('/baomuonx')).toBeNull();
  });
});
