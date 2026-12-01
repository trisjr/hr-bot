import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import { getMimeType } from 'hono/utils/mime';
import type { SiteDeps } from './deps.js';
import { pathOf } from './return-to.js';
import { readSessionAndRenew } from './session.js';

const NOT_FOUND = 'Không tìm thấy.';
const NO_BUILD = 'Chưa có bản build của web. Chạy `pnpm --filter @hr-bot/web build` (hoặc đặt WEB_DIST_DIR) rồi thử lại.';
const ASSETS = '/assets';
const IMMUTABLE = 'public, max-age=31536000, immutable';

const isUnder = (prefix: string, pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

type Lookup = { kind: 'unsafe' } | { kind: 'none' } | { kind: 'file'; file: string; isIndex: boolean };

/**
 * Tìm file trong `root` ứng với đường dẫn URL. `unsafe`: sau khi giải mã có thành phần bắt đầu bằng `.`, `\`, NUL, mã hóa hỏng,
 * hoặc trỏ ra ngoài `root` (kể cả qua symlink). `none`: không có file thường nào ở đó.
 */
async function lookup(root: string, pathname: string): Promise<Lookup> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { kind: 'unsafe' };
  }
  // Thành phần bắt đầu bằng dấu chấm (`.env`, `.git`, `.DS_Store`, `..`) không bao giờ được phục vụ.
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').some((part) => part.startsWith('.'))) {
    return { kind: 'unsafe' };
  }
  const candidate = path.join(root, decoded);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) return { kind: 'unsafe' };
  try {
    const [file, realRoot] = await Promise.all([realpath(candidate), realpath(root)]);
    if (!file.startsWith(realRoot + path.sep)) return { kind: file === realRoot ? 'none' : 'unsafe' };
    if (!(await stat(file)).isFile()) return { kind: 'none' };
    return { kind: 'file', file, isIndex: path.relative(realRoot, file) === 'index.html' };
  } catch {
    return { kind: 'none' };
  }
}

/**
 * Bản build của web (`distDir`): file tĩnh công khai, mọi `GET` còn lại (trừ `/api` và `/auth`) là route của SPA,
 * trả `index.html` khi có phiên và đẩy sang `/dang-nhap?returnTo=…` khi chưa. Thiếu `distDir` thì dựng vẫn được,
 * route SPA trả 503 kèm cách build.
 */
export function createWeb(deps: SiteDeps, { distDir }: { distDir: string }): Hono {
  const root = path.resolve(distDir);
  const { site } = deps.config;
  const app = new Hono();

  app.all('*', async (c) => {
    c.header('X-Content-Type-Options', 'nosniff');
    // Hono chạy `HEAD` qua handler của `GET` rồi bỏ body, nên chỉ cần cho `HEAD` đi tiếp.
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      c.header('Allow', 'GET, HEAD');
      return c.text('Phương thức không được hỗ trợ.', 405);
    }
    const { pathname } = new URL(c.req.url);
    // `/api` và `/auth` có router riêng: đường dẫn lạ ở đó là 404, không phải trang.
    if (isUnder('/api', pathname) || isUnder('/auth', pathname)) return c.text(NOT_FOUND, 404);

    const found = await lookup(root, pathname);
    if (found.kind === 'unsafe') return c.text(NOT_FOUND, 404);
    if (found.kind === 'file' && !found.isIndex) {
      c.header('Content-Type', getMimeType(found.file) ?? 'application/octet-stream');
      c.header('Cache-Control', isUnder(ASSETS, pathname) ? IMMUTABLE : 'no-cache');
      return c.body(new Uint8Array(await readFile(found.file)));
    }
    // Dưới /assets mà không có file là 404 thật, không trả trang để lỗi thiếu bundle không bị che.
    if (isUnder(ASSETS, pathname)) return c.text(NOT_FOUND, 404);

    if ((await readSessionAndRenew(c, site, deps.clock)) === null) {
      return c.redirect(`/dang-nhap?returnTo=${encodeURIComponent(pathOf(c.req.url))}`, 302);
    }
    try {
      const index = await readFile(path.join(root, 'index.html'), 'utf8');
      c.header('Cache-Control', 'no-cache');
      return c.html(index);
    } catch {
      c.header('Cache-Control', 'no-store');
      return c.text(NO_BUILD, 503);
    }
  });

  return app;
}
