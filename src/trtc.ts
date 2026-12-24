import { Api } from "tls-sig-api-v2";

const SDK_APP_ID = 20052217;
export const USER_SIG_EXPIRY_SECONDS = 24 * 60 * 60;

export function createUserSig(secretKey: string, userId: string): string {
  const api = new Api(SDK_APP_ID, secretKey);
  return api.genUserSig(userId, USER_SIG_EXPIRY_SECONDS);
}
