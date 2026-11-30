import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import type { Viewer } from './viewer.js';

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

function navLinks(viewer: Viewer): { href: string; label: string }[] {
  const role = viewer.employee?.role;
  const links = [{ href: '/', label: 'Hôm nay' }];
  if (role === 'Head' || role === 'Admin' || role === 'CEO') links.push({ href: '/duyet', label: 'Duyệt đơn' });
  if (role === 'Admin') {
    links.push({ href: '/admin/cham-ho', label: 'Chấm hộ' }, { href: '/admin/xuat-cong', label: 'Xuất công' });
  }
  if (role === 'Admin' || role === 'Head' || role === 'CEO' || viewer.isOwner) {
    links.push({ href: '/bao-cao', label: 'Báo cáo' });
  }
  return links;
}

export async function layout(
  viewer: Viewer,
  title: string,
  body: HtmlEscapedString | Promise<HtmlEscapedString>,
): Promise<HtmlEscapedString> {
  const name = viewer.employee?.fullName ?? viewer.upn;
  return html`<!doctype html>
    <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title} - HR</title>
        <style>
          body { font-family: system-ui, sans-serif; margin: 0; color: #1a1a1a; background: #f6f7f9; }
          header, main { max-width: 40rem; margin: 0 auto; padding: 0.75rem 1rem; }
          header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
          nav { display: flex; flex-wrap: wrap; gap: 0.75rem; max-width: 40rem; margin: 0 auto; padding: 0 1rem; }
          nav a { color: #0b5cad; }
          button { font: inherit; padding: 0.6rem 1rem; min-height: 2.75rem; }
          h1 { font-size: 1.25rem; }
          h2 { font-size: 1.05rem; margin: 0 0 0.25rem; }
          .block { background: #fff; border-radius: 0.5rem; padding: 0.75rem 1rem; margin-bottom: 0.75rem; }
          .subtle { color: #666; margin: 0.25rem 0; }
          .good { color: #1b7a3a; font-weight: 600; }
          .warn { color: #a15c00; }
          textarea { display: block; width: 100%; box-sizing: border-box; font: inherit; margin-bottom: 0.5rem; }
        </style>
      </head>
      <body>
        <header>
          <strong>${name}</strong>
          <form method="post" action="/auth/logout"><button type="submit">Đăng xuất</button></form>
        </header>
        <nav>${navLinks(viewer).map((l) => html`<a href="${l.href}">${l.label}</a>`)}</nav>
        <main>
          <h1>${title}</h1>
          ${await body}
        </main>
      </body>
    </html>`;
}
