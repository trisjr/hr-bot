/**
 * Mọi chữ hiển thị trong báo cáo nằm ở đây. Test import nhãn từ file này, không gõ lại chữ,
 * nên đổi chữ không làm vỡ test.
 */
export const LABELS = {
  dataErrors: {
    outBeforeIn: (name: string, part: string) => `${name}: Out ${part} sớm hơn In`,
    outWithoutIn: (name: string, part: string) => `${name}: có Out ${part} mà không có In`,
    upnUnmatched: (upn: string) => `Người đã cài app nhưng UPN không khớp ai trong HR_Employees: ${upn}`,
    unitHeadCount: (unit: string, heads: number) =>
      `Unit ${unit} có ${heads} Head đang Active (cần đúng 1)`,
    unitMissing: (name: string) => `${name}: Member hoặc Head chưa có Unit`,
    inactiveNoEndDate: (name: string) => `${name}: Active = Không nhưng chưa có EndDate`,
    leaveOverlap: (name: string, shift: string) => `${name}: hai dòng nghỉ trùng ca ${shift}`,
    parts: { morning: 'ca sáng', afternoon: 'ca chiều', weekend: 'ngày OT' },
  },
  common: {
    noData: '—',
    noUnit: 'Chưa có Unit',
    morning: 'sáng',
    afternoon: 'chiều',
    leaveType: { P: 'Nghỉ phép (P)', 'Ô': 'Nghỉ ốm (Ô)', KL: 'Nghỉ không lương (KL)' },
    leaveHalf: { 'Cả ngày': 'cả ngày', 'Sáng': 'ca sáng', 'Chiều': 'ca chiều' },
    requestType: {
      LATE_GRACE: 'Xin ân hạn đi muộn',
      MISSING_PUNCH: 'Giải trình thiếu mốc',
      NO_LOGWORK: 'Giải trình thiếu logwork',
      OT: 'Đăng ký OT',
      LATE_NOTICE: 'Báo trước đi muộn',
    },
    violation: {
      LATE_NOT_GRACED: 'đi muộn không được ân hạn',
      EARLY_LEAVE: 'về sớm',
      MISSING_DATA: 'thiếu dữ liệu',
      NO_LOGWORK: 'thiếu logwork',
    },
  },
} as const;
