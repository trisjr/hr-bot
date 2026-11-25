/** Thư viện file `HR_Exports`. */
export interface ExportStore {
  /**
   * Trùng tên file thì reject, không ghi đè; nơi gọi tự đặt tên duy nhất.
   * `url` là đường dẫn của file trong thư viện, mở bằng quyền vào site (không phải link chia sẻ).
   */
  save(fileName: string, content: Uint8Array): Promise<{ url: string }>;
}
