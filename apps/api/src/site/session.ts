import type { Context, Env, Input } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Config } from '../shared/config.js';
import type { Clock } from '../shared/ports/clock.js';

export const SESSION_COOKIE = 'hr_session';
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
/** Phiên đã cấp quá chừng này thì được cấp lại cookie mới (T8). */
export const RENEW_AFTER_SECONDS = 24 * 60 * 60;

const nowSeconds = (clock: Clock) => Math.floor(clock.now().getTime() / 1000);

/** Giá trị trong cookie ký: `${upn}|${hếtHạnEpochGiây}`. */
export function sessionValue(upn: string, clock: Clock): string {
  return `${upn}|${nowSeconds(clock) + SESSION_SECONDS}`;
}

export const cookieOptions = (site: Config['site'], maxAge: number) => ({
  httpOnly: true,
  sameSite: 'Lax' as const,
  path: '/',
  maxAge,
  secure: new URL(site.baseUrl).protocol === 'https:',
});

export async function startSession<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>, site: Config['site'], clock: Clock, upn: string): Promise<void> {
  await setSignedCookie(c, SESSION_COOKIE, sessionValue(upn, clock), site.sessionSecret, cookieOptions(site, SESSION_SECONDS));
}

export function endSession<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

/** Phiên hợp lệ trong cookie; thiếu, bị sửa hoặc hết hạn (theo `clock`) thì `null`. */
async function parseSession<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>, site: Config['site'], clock: Clock): Promise<{ upn: string; expires: number } | null> {
  const value = await getSignedCookie(c, site.sessionSecret, SESSION_COOKIE);
  if (!value) return null;
  const cut = value.lastIndexOf('|');
  if (cut <= 0) return null;
  const expires = Number(value.slice(cut + 1));
  if (!Number.isFinite(expires) || expires <= nowSeconds(clock)) return null;
  return { upn: value.slice(0, cut), expires };
}

/** UPN của phiên hợp lệ; cookie thiếu, bị sửa hoặc hết hạn (theo `clock`) thì `null`. */
export async function readSession<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>, site: Config['site'], clock: Clock): Promise<string | null> {
  return (await parseSession(c, site, clock))?.upn ?? null;
}

/** Như `readSession`; phiên đã cấp quá 24 giờ thì cấp lại cookie 7 ngày. */
export async function readSessionAndRenew<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>, site: Config['site'], clock: Clock): Promise<string | null> {
  const session = await parseSession(c, site, clock);
  if (session === null) return null;
  if (session.expires - SESSION_SECONDS + RENEW_AFTER_SECONDS <= nowSeconds(clock)) {
    await startSession(c, site, clock, session.upn);
  }
  return session.upn;
}
