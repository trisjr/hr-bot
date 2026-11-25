import type { ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { LocalDate, LocalTime } from '../shared/time.js';
import type { PunchSlot } from './action-data.js';
import { card, execute, text, type Card } from './common.js';

export const SLOT_LABELS: Record<PunchSlot, string> = {
  inMorning: 'In sáng',
  outMorning: 'Out sáng',
  inAfternoon: 'In chiều',
  outAfternoon: 'Out chiều',
};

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

/** Mẫu ở mục 1.5 của spec gốc; mỗi lần chấm hộ chọn 1 trong 4 mốc. */
export function renderProxyForm(d: {
  employees: Pick<Employee, 'personnelId' | 'fullName' | 'unit'>[];
  workDate: LocalDate;
  time: LocalTime;
}): Card {
  return card(
    'Chấm công hộ (Admin)',
    [
      {
        type: 'Input.ChoiceSet',
        id: 'mode',
        label: 'Phạm vi áp dụng',
        style: 'expanded',
        value: 'one',
        isRequired: true,
        choices: [
          { title: '1 nhân viên (ghi đè mốc đã có)', value: 'one' },
          { title: 'Toàn bộ công ty (chỉ điền mốc còn trống)', value: 'all' },
        ],
      },
      {
        type: 'Input.ChoiceSet',
        id: 'personnelId',
        label: 'Chọn nhân viên',
        placeholder: 'Bỏ trống khi chọn toàn bộ công ty',
        choices: d.employees.map((e) => ({
          title: `${e.personnelId} - ${e.fullName}${e.unit ? ` (${e.unit})` : ''}`,
          value: e.personnelId,
        })),
      },
      {
        type: 'Input.ChoiceSet',
        id: 'slot',
        label: 'Mốc',
        value: 'inMorning',
        isRequired: true,
        choices: Object.entries(SLOT_LABELS).map(([value, title]) => ({ title, value })),
      },
      { type: 'Input.Date', id: 'workDate', label: 'Ngày', value: d.workDate, isRequired: true },
      { type: 'Input.Time', id: 'time', label: 'Giờ ghi nhận', value: d.time, isRequired: true },
      { type: 'Input.Text', id: 'reason', label: 'Lý do (bắt buộc)', isRequired: true, errorMessage: 'Nhập lý do', maxLength: 500 },
    ],
    [execute('Tiếp tục và xác nhận', { verb: 'proxy' }, 'positive')],
  );
}
