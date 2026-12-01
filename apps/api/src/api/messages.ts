export const UNKNOWN_VIEWER = 'Chưa nhận ra bạn, liên hệ HR.';
export const ACTION_FAILED = 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.';

export const UNKNOWN_ACTION = 'Thẻ không hợp lệ hoặc không còn dùng được.';

export const REPORT_FORBIDDEN = 'Bạn không có quyền xem báo cáo.';

/** Các verb mà trang giai đoạn 1 thật sự gửi lên; handler bot của verb khác (`lateNotice`, `otRequest`, `otPunch`) vẫn còn nhưng site không nhận. */
export const PHASE1_VERBS = new Set(['punch', 'lateReason', 'recheckLogwork', 'explain', 'decide', 'proxy']);
