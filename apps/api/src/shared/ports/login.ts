/** Kho token đăng nhập và bộ đếm lượt xin link (spec mục 7). Chỉ bản Postgres cài. */
export interface LoginStore {
  /** Vô hiệu mọi token chưa dùng của `email` rồi lưu token mới (chỉ lưu hash). */
  replaceToken(email: string, tokenHash: string, expiresAt: Date, now: Date): Promise<void>;
  /** Hash khớp, chưa dùng và `expiresAt > now` thì đánh dấu đã dùng và trả email; ngược lại `null`. */
  consume(tokenHash: string, now: Date): Promise<string | null>;
  /** Số lượt có `at >= since`. */
  countAttempts(scope: 'email' | 'ip', key: string, since: Date): Promise<number>;
  recordAttempt(scope: 'email' | 'ip', key: string, at: Date): Promise<void>;
  /** Xóa token có `created_at < before` và lượt có `at < before`. */
  prune(before: Date): Promise<void>;
}

export interface LoginService {
  /** Gửi link vào Teams nếu email hợp lệ và chưa bị chặn. Không ném vì email sai hay bị chặn. */
  requestLink(i: { email: string; ip: string; returnTo?: string }): Promise<void>;
  /** Email (chữ thường) của token còn hạn, chưa dùng; ngược lại `null`. */
  consume(token: string): Promise<string | null>;
  /** Cho script vận hành: trả URL, không gửi Teams, không tính giới hạn; `null` nếu email không hợp lệ. */
  issueLink(email: string, returnTo?: string): Promise<string | null>;
}
