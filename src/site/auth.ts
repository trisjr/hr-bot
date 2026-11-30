import * as oidc from 'openid-client';
import type { Config } from '../shared/config.js';

export interface AuthProvider {
  begin(redirectUri: string): Promise<{ url: string; pending: string }>;
  /** Kiểm state, nonce, PKCE; trả `preferred_username` (rơi về claim `upn`, rồi `email`). Ném lỗi khi không hợp lệ. */
  complete(callbackUrl: URL, pending: string, redirectUri: string): Promise<string>;
}

interface Pending {
  state: string;
  nonce: string;
  codeVerifier: string;
}

const SCOPE = 'openid profile email';

export function createEntraAuth(entra: Config['entra']): AuthProvider {
  const issuer = new URL(`https://login.microsoftonline.com/${entra.tenantId}/v2.0`);
  let discovered: Promise<oidc.Configuration> | undefined;
  const configuration = () => {
    discovered ??= oidc.discovery(issuer, entra.clientId, entra.clientSecret).catch((e: unknown) => {
      discovered = undefined; // lần sau thử lại
      throw e;
    });
    return discovered;
  };

  return {
    async begin(redirectUri) {
      const config = await configuration();
      const pending: Pending = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        codeVerifier: oidc.randomPKCECodeVerifier(),
      };
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: SCOPE,
        state: pending.state,
        nonce: pending.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(pending.codeVerifier),
        code_challenge_method: 'S256',
      });
      return { url: url.href, pending: JSON.stringify(pending) };
    },

    async complete(callbackUrl, pendingJson, redirectUri) {
      const config = await configuration();
      const pending = JSON.parse(pendingJson) as Pending;
      const tokens = await oidc.authorizationCodeGrant(
        config,
        callbackUrl,
        { pkceCodeVerifier: pending.codeVerifier, expectedState: pending.state, expectedNonce: pending.nonce, idTokenExpected: true },
        { redirect_uri: redirectUri },
      );
      const claims = tokens.claims();
      for (const key of ['preferred_username', 'upn', 'email']) {
        const value = claims?.[key];
        if (typeof value === 'string' && value !== '') return value;
      }
      throw new Error('id_token không có preferred_username, upn hay email');
    },
  };
}
