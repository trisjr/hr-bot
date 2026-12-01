/** Đã có file cùng tên trong `HR_Exports` (B14: không ghi đè). */
export class ExportNameConflictError extends Error {
  constructor(readonly fileName: string) {
    super(`HR_Exports đã có file ${fileName}`);
    this.name = 'ExportNameConflictError';
  }
}

/** Thư viện file `HR_Exports`. */
export interface ExportStore {
  /**
   * Trùng tên file thì reject bằng `ExportNameConflictError`, không ghi đè; nơi gọi tự đặt tên duy nhất.
   * `url` là đường dẫn của file trong thư viện, mở bằng quyền vào site (không phải link chia sẻ).
   */
  save(fileName: string, content: Uint8Array): Promise<{ url: string }>;
}

/** Đọc file xuất công đã lưu, cho route tải file. */
export interface ExportReader {
  /** File chưa có thì trả `null`. */
  read(fileName: string): Promise<Uint8Array | null>;
}
