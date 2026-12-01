/** Chỉ nhận path nội bộ: bắt đầu bằng "/" và không phải "//" (tránh redirect sang site khác). */
export function safeReturnTo(value: string | undefined): string {
  if (value === undefined || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  // Trình duyệt bỏ TAB/LF khi phân tích URL, nên `/\t/evil.com` thành `//evil.com`; ký tự điều khiển cũng làm `redirect` ném lỗi.
  if ([...value].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) return '/';
  try {
    if (new URL(value, 'https://x.invalid').origin !== 'https://x.invalid') return '/';
  } catch {
    return '/';
  }
  return value;
}

/** Path + query của một URL tuyệt đối hoặc tương đối, đã qua `safeReturnTo`; không phân tích được thì "/". */
export function pathOf(raw: string | undefined): string {
  if (!raw) return '/';
  try {
    const url = new URL(raw, 'http://placeholder.invalid');
    return safeReturnTo(url.pathname + url.search);
  } catch {
    return '/';
  }
}
