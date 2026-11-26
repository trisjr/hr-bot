import { TZDate } from '@date-fns/tz';
import type { IAdaptiveCard, IExecuteAction, ITextBlock } from '@microsoft/teams.cards';
import { BUSINESS_TZ, type LocalDate } from '../shared/time.js';
import type { ActionSeed } from './action-data.js';

export type Card = IAdaptiveCard;
export type CardElement = IAdaptiveCard['body'][number];
export type CardAction = NonNullable<IAdaptiveCard['actions']>[number];

const pad = (n: number) => String(n).padStart(2, '0');

export function text(value: string, opts: Omit<ITextBlock, 'type' | 'text'> = {}): ITextBlock {
  return { type: 'TextBlock', text: value, wrap: true, ...opts };
}

export function card(title: string, body: CardElement[], actions: CardAction[] = []): Card {
  const result: Card = {
    type: 'AdaptiveCard',
    version: '1.5',
    body: [text(title, { weight: 'Bolder', size: 'Medium' }), ...body],
  };
  if (actions.length > 0) result.actions = actions;
  return result;
}

/**
 * Nút `Action.Execute`. `data` chỉ chứa các trường cố định của thẻ; trường lấy từ ô nhập
 * (lý do, ghi chú, ...) để Teams tự ghép theo `id` của ô, không đặt sẵn ở đây.
 */
export function execute(
  title: string,
  data: ActionSeed,
  style?: 'positive' | 'destructive',
): IExecuteAction {
  const action: IExecuteAction = { type: 'Action.Execute', title, verb: data.verb, data: { ...data } };
  if (style) action.style = style;
  return action;
}

/** `HH:MM` theo giờ VN. */
export function formatTime(instant: Date): string {
  const z = new TZDate(instant.getTime(), BUSINESS_TZ);
  return `${pad(z.getHours())}:${pad(z.getMinutes())}`;
}

/** `DD/MM/YYYY`. */
export function formatDate(date: LocalDate): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

/** `DD/MM/YYYY HH:MM` theo giờ VN. */
export function formatDateTime(instant: Date): string {
  const z = new TZDate(instant.getTime(), BUSINESS_TZ);
  return `${pad(z.getDate())}/${pad(z.getMonth() + 1)}/${z.getFullYear()} ${formatTime(instant)}`;
}

export function renderNotice(title: string, lines: string[]): Card {
  return card(title, lines.map((l) => text(l)));
}

export const EXPIRED_TEXT = 'Đã hết hạn, vui lòng giải trình';

/** Thẻ hết hạn: bỏ mọi nút, giữ các mốc đã ghi (`marks`) để người bấm không mất thông tin. */
export function renderExpired(title: string, workDate: LocalDate, marks: string[] = []): Card {
  return card(title, [
    text(`Ngày ${formatDate(workDate)}`, { isSubtle: true }),
    ...marks.map((m) => text(m)),
    text(EXPIRED_TEXT, { color: 'Attention' }),
  ]);
}
