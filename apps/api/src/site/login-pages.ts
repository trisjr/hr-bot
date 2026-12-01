// Trang đăng nhập do server dựng: HTML thuần, không script, mọi giá trị chèn vào đều được escape.

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);

const STYLE = `body{font-family:system-ui,sans-serif;max-width:26rem;margin:4rem auto;padding:0 1rem;color:#1f2937}
h1{font-size:1.4rem}label{display:block;margin:1rem 0 .3rem}
input[type=email]{width:100%;padding:.5rem;font-size:1rem;box-sizing:border-box}
button{margin-top:1rem;padding:.6rem 1.2rem;font-size:1rem;cursor:pointer}`;

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${esc(title)}</h1>
${body}
</body>
</html>`;
}

/** Form nhập email; `returnTo` đã qua `safeReturnTo`. */
export function loginPage(returnTo: string): string {
  return page(
    'Đăng nhập HR Bot',
    `<p>Nhập email công ty, link đăng nhập sẽ được gửi vào Teams của bạn.</p>
<form method="post" action="/auth/request">
<label for="email">Email</label>
<input id="email" name="email" type="email" required autocomplete="email" autofocus>
<input type="hidden" name="returnTo" value="${esc(returnTo)}">
<button type="submit">Gửi link đăng nhập</button>
</form>`,
  );
}

/** Luôn giống nhau, dù email có trong hệ thống hay không. */
export function requestedPage(): string {
  return page(
    'Kiểm tra Teams',
    `<p>Nếu email có trong hệ thống, link đăng nhập đã được gửi vào Teams.</p>
<p><a href="/dang-nhap">Quay lại</a></p>`,
  );
}

/** Trang trung gian của link: phải bấm nút mới dùng token, để trình xem trước link của Teams không dùng mất. */
export function verifyPage(token: string, returnTo: string): string {
  return page(
    'Đăng nhập HR Bot',
    `<form method="post" action="/auth/verify">
<input type="hidden" name="token" value="${esc(token)}">
<input type="hidden" name="returnTo" value="${esc(returnTo)}">
<button type="submit">Đăng nhập</button>
</form>`,
  );
}

export function invalidLinkPage(): string {
  return page(
    'Không đăng nhập được',
    `<p>Link không hợp lệ hoặc đã hết hạn.</p>
<p><a href="/dang-nhap">Xin link mới</a></p>`,
  );
}
