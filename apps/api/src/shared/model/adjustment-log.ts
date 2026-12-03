/** `Admin xử lý`, `Mở lại`: trạng thái một việc Admin xử lý đổi (`recordId` là mã việc, `field` là `Status`). */
export type AdjustmentSource = 'ADMIN_PROXY' | 'Admin xử lý' | 'Mở lại';

/** Một item của `HR_Adjustment_Logs`: mỗi trường bị đổi một dòng. */
export interface AdjustmentLog {
  id: string;
  at: Date;
  /** PersonnelID của người thực hiện. */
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
