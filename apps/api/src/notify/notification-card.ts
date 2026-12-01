// Thẻ thông báo tĩnh cho Power Automate: tiêu đề, 1-3 dòng và đúng một nút mở trang trên site (design Power
// Automate mục 5.2, 5.4). Không có ô nhập, không có nút ghi dữ liệu.
import type { CardIntent } from '../shared/ports/card-sender.js';
import { formatDate, formatTime } from '../shared/format.js';
import { isoWeekOf, localDateOf } from '../shared/time.js';

export interface NotificationCard {
  type: 'AdaptiveCard';
  $schema: string;
  version: '1.4';
  body: unknown[];
  actions: [{ type: 'Action.OpenUrl'; title: string; url: string }];
}

/** Trang trên site mà nút của thông báo mở. `baseUrl` không có `/` ở cuối. */
export function linkFor(intent: CardIntent, baseUrl: string): string {
  switch (intent.kind) {
    case 'CHECK_IN':
    case 'CHECK_OUT':
    case 'OT_PUNCH':
      return `${baseUrl}/`;
    case 'EXPLANATION': {
      const page = `${baseUrl}/giai-trinh/${intent.workDate}/${intent.requestType}`;
      return intent.shift === null ? page : `${page}/${encodeURIComponent(intent.shift)}`;
    }
    case 'APPROVAL':
      return `${baseUrl}/duyet/${encodeURIComponent(intent.requestId)}`;
    case 'REPORT':
      return `${baseUrl}/bao-cao/${intent.period === 'Ngày' ? 'ngay' : 'tuan'}/${intent.workDate}`;
    case 'EXPORT_READY':
      return intent.url;
    case 'ADMIN_ALERT':
      return `${baseUrl}/bao-cao/ngay/${intent.workDate}`;
  }
}

interface Copy {
  title: string;
  lines: string[];
  button: string;
}

const shiftWord = (shift: string) => shift.toLowerCase();

function copyOf(intent: CardIntent): Copy {
  const date = formatDate(intent.workDate);
  switch (intent.kind) {
    case 'CHECK_IN':
    case 'CHECK_OUT': {
      const word = `check-${intent.kind === 'CHECK_IN' ? 'in' : 'out'} ca ${shiftWord(intent.shift)}`;
      return {
        title: word.charAt(0).toUpperCase() + word.slice(1),
        lines: [`Đã tới giờ ${word} ngày ${date}.`],
        button: 'Mở trang chấm công',
      };
    }
    case 'EXPLANATION': {
      const issue =
        intent.requestType === 'NO_LOGWORK'
          ? `Ngày ${date} chưa có logwork.`
          : intent.shift === null
            ? `Ngày ${date} thiếu mốc giờ.`
            : `Ca ${shiftWord(intent.shift)} ngày ${date} thiếu mốc giờ.`;
      const due = `${formatTime(intent.deadline)} ${formatDate(localDateOf(intent.deadline))}`;
      return { title: 'Cần giải trình', lines: [issue, `Hạn nộp: ${due}.`], button: 'Giải trình' };
    }
    case 'APPROVAL':
      return { title: 'Có đơn cần duyệt', lines: ['Có một đơn mới đang chờ bạn duyệt.'], button: 'Xem đơn' };
    case 'REPORT': {
      const week = String(isoWeekOf(intent.workDate).week).padStart(2, '0');
      return {
        title: intent.period === 'Ngày' ? `Báo cáo ngày ${date}` : `Báo cáo tuần W${week}`,
        lines: ['Báo cáo đã sẵn sàng.'],
        button: 'Xem báo cáo',
      };
    }
    case 'EXPORT_READY':
      return { title: `Bảng công tháng ${intent.month}`, lines: ['File bảng công đã tạo xong.'], button: 'Mở file' };
    case 'ADMIN_ALERT':
      return { title: 'Cảnh báo', lines: [intent.message], button: 'Mở báo cáo hôm nay' };
    case 'OT_PUNCH':
      return { title: 'Chấm giờ OT', lines: [`Đã tới giờ chấm OT ngày ${date}.`], button: 'Mở trang chấm công' };
  }
}

/** Thẻ gửi link đăng nhập (spec mục 7). */
export function loginLinkCard(url: string): NotificationCard {
  return {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: [
      { type: 'TextBlock', text: 'Đăng nhập HR Bot', weight: 'Bolder', size: 'Medium', wrap: true },
      {
        type: 'TextBlock',
        text: 'Bấm nút bên dưới để đăng nhập. Link dùng được một lần và hết hạn sau 10 phút.',
        wrap: true,
      },
    ],
    actions: [{ type: 'Action.OpenUrl', title: 'Đăng nhập', url }],
  };
}

export function notificationCard(intent: CardIntent, baseUrl: string): NotificationCard {
  const { title, lines, button } = copyOf(intent);
  return {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: [
      { type: 'TextBlock', text: `HR Bot: ${title}`, weight: 'Bolder', size: 'Medium', wrap: true },
      ...lines.map((line) => ({ type: 'TextBlock', text: line, wrap: true })),
    ],
    actions: [{ type: 'Action.OpenUrl', title: button, url: linkFor(intent, baseUrl) }],
  };
}
