export const UNKNOWN_VIEWER = 'Account not recognized. Please contact HR.';
export const ACTION_FAILED = 'Bot encountered an error processing your action. Please try again in a few minutes.';

export const UNKNOWN_ACTION = 'This card is invalid or no longer usable.';

export const REPORT_FORBIDDEN = 'You do not have permission to view this report.';

/** Các verb mà trang giai đoạn 1 thật sự gửi lên; handler bot của verb khác (`lateNotice`, `otRequest`, `otPunch`) vẫn còn nhưng site không nhận. */
export const PHASE1_VERBS = new Set(['punch', 'lateReason', 'recheckLogwork', 'explain', 'decide', 'proxy']);
