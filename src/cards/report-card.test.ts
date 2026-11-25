import { describe, expect, test } from 'vitest';
import type { ReportDocument } from '../shared/ports/reports.js';
import { parseLocalDate } from '../shared/time.js';
import { renderAdminAlert, renderExportReady, renderReport } from './report-card.js';
import { allActions, allText, findAction } from './testing.js';

const D = parseLocalDate('2026-12-07');

const DOC: ReportDocument = {
  title: 'Báo cáo chấm công Admin',
  sections: [
    { kind: 'metrics', heading: 'Tổng quan', items: [{ label: 'Attendance Rate', value: '96,0%' }] },
    { kind: 'list', heading: 'Chưa check-out', emptyText: 'Không có ai', items: [] },
    {
      kind: 'list',
      heading: 'Đơn chờ duyệt',
      emptyText: 'Không có đơn',
      items: [
        { text: 'TNM001 thiếu Out chiều', approvalRequestId: 'REQ-1' },
        { text: 'TNM002 ghi chú', approvalRequestId: null },
      ],
    },
    { kind: 'table', heading: 'Theo Unit', columns: ['Unit', 'Đúng giờ', 'Muộn'], rows: [['Ocean', '5', '1']] },
  ],
};

describe('thẻ báo cáo', () => {
  test('thẻ báo cáo: metrics, list rỗng hiện emptyText, dòng có approvalRequestId có nút decide from report, table có đủ cột', () => {
    const c = renderReport('Ngày', DOC, D);
    const t = allText(c);
    expect(t).toContain('Báo cáo chấm công Admin');
    expect(t).toContain('07/12/2026');
    expect(t).toContain('Attendance Rate');
    expect(t).toContain('96,0%');
    expect(t).toContain('Không có ai');
    expect(t).not.toContain('Không có đơn');
    expect(findAction(c, 'decide', { requestId: 'REQ-1', decision: 'approve', from: 'report' })).toBeDefined();
    expect(findAction(c, 'decide', { requestId: 'REQ-1', decision: 'reject', from: 'report' })).toBeDefined();
    expect(allActions(c).filter((a) => a.verb === 'decide')).toHaveLength(2);
    const table = c.body.find((e) => e.type === 'Table');
    expect(table).toMatchObject({ type: 'Table', columns: [{}, {}, {}], firstRowAsHeaders: true });
    for (const col of ['Unit', 'Đúng giờ', 'Muộn', 'Ocean']) expect(t).toContain(col);
    expect(c.version).toBe('1.5');
  });

  test('thẻ xuất bảng công có nút mở link', () => {
    const c = renderExportReady('11/2026', 'https://sp/BangCong.xlsx');
    expect(allActions(c)).toEqual([{ type: 'Action.OpenUrl', title: 'Mở file', url: 'https://sp/BangCong.xlsx' }]);
  });

  test('thẻ cảnh báo Admin hiện nội dung', () => {
    expect(allText(renderAdminAlert('Không ghi được log'))).toContain('Không ghi được log');
  });
});
