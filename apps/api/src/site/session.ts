import type { Context, Env, Input } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Config } from '../shared/config.js';
import type { Clock } from '../shared/ports/clock.js';

export const SESSION_COOKIE = 'hr_session';
export const OIDC_COOKIE = 'hr_oidc';
export const SESSION_SECONDS = 12 * 60 * 60;
export const OIDC_SECONDS = 10 * 60;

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

/** UPN của phiên hợp lệ; cookie thiếu, bị sửa hoặc hết hạn (theo `clock`) thì `null`. */
export async function readSession<E extends Env, P extends string, I extends Input>(c: Context<E, P, I>, site: Config['site'], clock: Clock): Promise<string | null> {
  const value = await getSignedCookie(c, site.sessionSecret, SESSION_COOKIE);
  if (!value) return null;
  const cut = value.lastIndexOf('|');
  if (cut <= 0) return null;
  const expires = Number(value.slice(cut + 1));
  if (!Number.isFinite(expires) || expires <= nowSeconds(clock)) return null;
  return value.slice(0, cut);
}
