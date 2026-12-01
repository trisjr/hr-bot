export type LogworkReadErrorKind = 'http' | 'timeout' | 'network' | 'shape' | 'invalid-input';

/** Lỗi phía bot khi đọc ClickUp. Thông báo không bao giờ chứa token. */
export class LogworkReadError extends Error {
  readonly kind: LogworkReadErrorKind;
  readonly status: number | undefined;

  constructor(kind: LogworkReadErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'LogworkReadError';
    this.kind = kind;
    this.status = status;
  }
}
