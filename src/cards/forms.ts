import type { ShiftName } from '../shared/model/attendance.js';
import type { LocalDate } from '../shared/time.js';
import { card, execute, text, type Card } from './common.js';

const shiftChoices = [
  { title: 'Sáng', value: 'Sáng' },
  { title: 'Chiều', value: 'Chiều' },
];

export function renderLateNoticeForm(d: { workDate: LocalDate; shift: ShiftName }): Card {
  return card(
    'Báo trước đi muộn',
    [
      text('Báo trước để được tạo đơn xin ân hạn khi bạn check-in muộn. Lời báo trước không tính là đã dùng ân hạn.', {
        isSubtle: true,
      }),
      { type: 'Input.Date', id: 'workDate', label: 'Ngày', value: d.workDate, isRequired: true },
      { type: 'Input.ChoiceSet', id: 'shift', label: 'Ca', value: d.shift, choices: shiftChoices, isRequired: true },
      { type: 'Input.Text', id: 'reason', label: 'Lý do', isRequired: true, errorMessage: 'Nhập lý do', maxLength: 500 },
    ],
    [execute('Gửi', { verb: 'lateNotice' }, 'positive')],
  );
}

export function renderOtRequestForm(d: { workDate: LocalDate }): Card {
  return card(
    'Đăng ký OT',
    [
      { type: 'Input.Date', id: 'workDate', label: 'Ngày', value: d.workDate, isRequired: true },
      { type: 'Input.Time', id: 'start', label: 'Giờ bắt đầu', isRequired: true },
      { type: 'Input.Time', id: 'end', label: 'Giờ kết thúc', isRequired: true },
      { type: 'Input.Text', id: 'reason', label: 'Lý do', isRequired: true, errorMessage: 'Nhập lý do', maxLength: 500 },
    ],
    [execute('Gửi đơn', { verb: 'otRequest' }, 'positive')],
  );
}
