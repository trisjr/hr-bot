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
  adminDaily: {
    title: (date: string) => `Báo cáo chấm công ngày ${date} (Admin)`,
    headings: {
      activeCount: 'Tổng nhân sự Active',
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      onTime: 'Đúng giờ',
      late: 'Đi muộn',
      leaves: 'Nghỉ phép',
      missing: 'Thiếu dữ liệu',
      audit: 'Giải trình',
      exceptions: 'Ngoại lệ',
      actions: 'Cần xử lý ngay',
      pending: 'Đơn chờ duyệt',
      dataErrors: 'Lỗi dữ liệu',
      notInstalled: 'Chưa cài bot',
    },
    emptyText: {
      late: 'Không có ai đi muộn',
      leaves: 'Không có ai nghỉ phép',
      missing: 'Không có ai thiếu dữ liệu',
      actions: 'Không có việc cần xử lý',
      pending: 'Không có đơn chờ duyệt',
      dataErrors: 'Không có lỗi dữ liệu',
      notInstalled: 'Mọi người đã cài bot',
    },
    metric: {
      active: 'Active',
      openShifts: 'Ca đang mở',
      onTime: 'Đúng giờ',
      sent: 'Đã gửi',
      pending: 'Chờ duyệt',
      approved: 'Đã duyệt',
      rejected: 'Từ chối',
      proxy: 'Chấm công hộ (ADMIN_PROXY)',
      autoFill: 'Tự điền',
      dataErrors: 'Lỗi dữ liệu',
    },
    checkedIn: (done: number, total: number) => `Đã check-in: ${done}/${total}`,
    notCheckedIn: (name: string) => `Chưa check-in: ${name}`,
    checkedOut: (done: number, total: number) => `Đã check-out: ${done}/${total}`,
    notCheckedOut: (name: string) => `Chưa check-out: ${name}`,
    lateLine: (name: string, minutes: number, shift: string, notified: boolean, graced: boolean) =>
      `${name}: muộn ${minutes} phút ca ${shift} (${notified ? 'đã báo trước' : 'chưa báo trước'}${graced ? ', đã ân hạn' : ''})`,
    leaveLine: (name: string, type: string, half: string) => `${name}: ${type} (${half})`,
    missingLine: (name: string, punches: string[]) => `${name}: thiếu ${punches.join(', ')}`,
    actionMissing: (name: string, punches: string[], deadline: string) =>
      `${name}: thiếu ${punches.join(', ')}, hạn giải trình ${deadline}`,
    actionPending: (name: string, type: string) => `${name}: ${type} đang chờ Admin duyệt`,
    pendingLine: (name: string, type: string, workDate: string, reason: string) =>
      `${name}: ${type} ngày ${workDate}${reason === '' ? '' : ` (${reason})`}`,
    notInstalledLine: (name: string, required: boolean) =>
      `${name} (${required ? 'phải chấm công' : 'không phải chấm công'})`,
  },
  headDaily: {
    title: (unit: string, date: string) => `Báo cáo Unit ${unit} ngày ${date}`,
    headings: {
      members: 'Quân số',
      attendance: 'Chấm công',
      late: 'Đi muộn',
      absent: 'Vắng mặt',
      pending: 'Đơn chờ bạn duyệt',
      exceptions: 'Ngoại lệ',
    },
    emptyText: {
      late: 'Không có ai đi muộn',
      absent: 'Không có ai vắng mặt',
      pending: 'Không có đơn nào chờ bạn duyệt',
      exceptions: 'Không có ngoại lệ',
      noMembers: 'Unit chưa có thành viên',
    },
    metric: { members: 'Thành viên', present: 'Có mặt' },
    noPunchData: 'chưa có dữ liệu điểm danh',
    compensated: (name: string) => `${name}: làm bù giờ`,
    waiting: (name: string, shift: string) => `${name}: ca ${shift} đang chờ xử lý`,
    absentLine: (name: string, reason: string) => `${name}: ${reason}`,
  },
  ceoDaily: {
    title: (date: string) => `Báo cáo điều hành ngày ${date}`,
    headings: { kpi: 'Chỉ số vận hành', bottleneck: 'Độ trễ phê duyệt' },
    metric: {
      personnel: 'Tổng nhân sự Active',
      attendance: 'Attendance Rate',
      onTime: 'On-time Rate',
      absence: 'Absence',
      exceptions: 'Exceptions',
      pendingHead: 'Chờ Head duyệt',
      pendingAdmin: 'Chờ HR xử lý',
    },
    rateDetail: (r: { numerator: number; denominator: number }, pct: string) =>
      `${pct} (${r.numerator}/${r.denominator})`,
    attendanceDetail: (pct: string, r: { numerator: number; denominator: number }, open: number) =>
      open > 0 ? `${pct} (${r.numerator}/${r.denominator} ca, ${open} ca đang mở)` : `${pct} (${r.numerator}/${r.denominator} ca)`,
    absenceDetail: (shifts: number, people: number) => `${shifts} ca (${people} người)`,
    pendingHeadDetail: (total: number, byUnit: string) => (byUnit === '' ? String(total) : `${total} (${byUnit})`),
    unitCount: (unit: string, count: number) => `${unit}: ${count}`,
  },
  hotspots: {
    UNIT_ON_TIME_DECLINING: {
      text: (unit: string) => `Unit ${unit}: On-time Rate giảm 2 tuần liên tiếp`,
      suggestion: (unit: string) => `Yêu cầu Head Unit ${unit} chấn chỉnh kỷ luật giờ giấc từ tuần kế tiếp`,
    },
    HEAD_PENDING_OVER_24H: {
      text: (unit: string, count: number) => `Head Unit ${unit} để ${count} đơn chờ duyệt quá 24 giờ`,
      suggestion: (unit: string) => `Nhắc Head Unit ${unit} xử lý các đơn tồn đọng`,
    },
    REPEAT_VIOLATOR_2_WEEKS: {
      text: (unit: string, count: number) =>
        `Unit ${unit}: ${count} người vi phạm lặp lại 2 tuần liên tiếp`,
      suggestion: (unit: string) => `Yêu cầu Head Unit ${unit} làm việc trực tiếp với các thành viên này`,
    },
  },
  common: {
    punch: (kind: 'In' | 'Out', part: string) => `${kind === 'In' ? 'Check-in' : 'Check-out'} ${part}`,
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
