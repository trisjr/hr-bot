import type { ITableCell, ITableRow } from '@microsoft/teams.cards';
import type { ReportDocument, ReportSection } from '../shared/ports/reports.js';
import type { LocalDate } from '../shared/time.js';
import { formatDate } from '../shared/format.js';
import { card, execute, text, type Card, type CardElement } from './common.js';

const cell = (value: string, bold = false): ITableCell => ({
  type: 'TableCell',
  items: [text(value, bold ? { weight: 'Bolder' } : {})],
});

function section(s: ReportSection): CardElement[] {
  const heading = text(s.heading, { weight: 'Bolder', spacing: 'Medium', separator: true });
  switch (s.kind) {
    case 'metrics':
      return [heading, { type: 'FactSet', facts: s.items.map((i) => ({ title: i.label, value: i.value })) }];
    case 'list':
      if (s.items.length === 0) return [heading, text(s.emptyText, { isSubtle: true })];
      return [
        heading,
        ...s.items.flatMap((item): CardElement[] => {
          const line = text(item.text, { spacing: 'Small' });
          if (item.approvalRequestId === null) return [line];
          const data = { verb: 'decide' as const, requestId: item.approvalRequestId, from: 'report' as const };
          return [
            line,
            {
              type: 'ActionSet',
              actions: [
                execute('Duyệt', { ...data, decision: 'approve' }, 'positive'),
                execute('Từ chối', { ...data, decision: 'reject' }, 'destructive'),
              ],
            },
          ];
        }),
      ];
    case 'table': {
      const rows: ITableRow[] = [
        { type: 'TableRow', cells: s.columns.map((c) => cell(c, true)) },
        ...s.rows.map((r): ITableRow => ({ type: 'TableRow', cells: r.map((v) => cell(v)) })),
      ];
      return [
        heading,
        { type: 'Table', firstRowAsHeaders: true, columns: s.columns.map(() => ({ width: 1 })), rows },
      ];
    }
  }
}

/** Chỉ trình bày `ReportDocument` do `reports-export` dựng; không tính lại số liệu. */
export function renderReport(period: 'Ngày' | 'Tuần', doc: ReportDocument, workDate: LocalDate): Card {
  return card(doc.title, [
    text(`Báo cáo ${period.toLowerCase()} · ${formatDate(workDate)}`, { isSubtle: true }),
    ...doc.sections.flatMap(section),
  ]);
}

export function renderExportReady(month: string, url: string): Card {
  return card(`Bảng công tháng ${month}`, [text('File Excel đã sẵn sàng.')], [
    { type: 'Action.OpenUrl', title: 'Mở file', url },
  ]);
}

export function renderAdminAlert(message: string): Card {
  return card('Cảnh báo vận hành', [text(message, { color: 'Attention' })]);
}
