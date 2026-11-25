export type AdjustmentSource = 'ADMIN_PROXY' | 'Giải trình duyệt' | 'Tự điền';

/** Người thực hiện khi thao tác do bot tự làm. */
export const BOT_ACTOR = 'BOT';

/** Một item của `HR_Adjustment_Logs`: mỗi trường bị đổi một dòng. */
export interface AdjustmentLog {
  id: string;
  at: Date;
  /** PersonnelID hoặc `BOT_ACTOR`. */
  actor: string;
  /** PersonnelID của người bị áp dụng. */
  subject: string;
  source: AdjustmentSource;
  recordId: string;
  /** Tên cột SharePoint bị đổi. */
  field: string;
  oldValue: string | null;
  newValue: string | null;
  reason: string | null;
}
