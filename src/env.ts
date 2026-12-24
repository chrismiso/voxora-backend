export interface Env {
  TRTC_SDK_SECRET_KEY: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  CORS_ALLOWED_ORIGINS: string;
  MIC_ROOMS: DurableObjectNamespace;
  RATE_LIMITER: DurableObjectNamespace;
}
