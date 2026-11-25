import { ClientSecretCredential } from '@azure/identity';
import type { Config } from '../../shared/config.js';

export interface TokenProvider {
  getToken(): Promise<string>;
}

const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';

/** Client credentials; `ClientSecretCredential` tự cache và làm mới token. */
export function createClientSecretTokenProvider(entra: Config['entra']): TokenProvider {
  const credential = new ClientSecretCredential(entra.tenantId, entra.clientId, entra.clientSecret);
  return {
    async getToken() {
      const token = await credential.getToken(GRAPH_SCOPE);
      return token.token;
    },
  };
}
