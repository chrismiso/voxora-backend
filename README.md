# vexora-backend

Separate Cloudflare Worker backend for Vexora TRTC credentials and microphone-slot access.

## External setup required

- A Cloudflare account and Wrangler authentication.
- Firebase project `vexora-7trd` remains outside this Worker.
- A Firebase Web/API project ID and its Google public signing keys are fetched automatically.
- A Firebase/Google service account with Firestore read access and its JSON credentials.
- The Tencent SDKSecretKey for SDKAppID `20052217`.
- Actual browser origins for Vexora clients. Native Flutter clients send no `Origin`.
- Confirm the Firestore room/member schema and IAM.

No Firebase or Tencent credentials are included.

## Configure secrets

Do not put secrets in `wrangler.toml` or Git:

```powershell
wrangler secret put TRTC_SDK_SECRET_KEY
wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
```

Set non-secret variables in `wrangler.toml` or Cloudflare environment variables:

- `FIREBASE_PROJECT_ID=vexora-7trd`
- `CORS_ALLOWED_ORIGINS=https://actual-vexora-client.example`

## Local development

Copy `.dev.vars.example` to `.dev.vars`, fill local placeholders, then:

```powershell
npm install
npm run test
npm run typecheck
npm run dev
```

Test with a Firebase ID token:

```powershell
curl.exe -i -X POST "http://localhost:8787/trtc/credentials" ^
  -H "Authorization: Bearer <Firebase_ID_Token>" ^
  -H "Content-Type: application/json" ^
  --data "{\"roomId\":1234}"
```

Never use a production SDKSecretKey or service-account JSON in chat or source control.

## TLS Sig compatibility

`tls-sig-api-v2@1.0.2` uses Node `crypto`, `zlib`, and `Buffer`. The Worker enables `nodejs_compat`. This package must be verified by running the local Wrangler bundle/typecheck/test and an emulator request. It may require replacing or adapting the package if its Node APIs are unsupported by the deployed Worker runtime.

## Endpoints

- `POST /trtc/credentials`
- `POST /trtc/rooms/{roomId}/microphones/claim`
- `POST /trtc/rooms/{roomId}/microphones/release`

Claims use a Durable Object as the atomic 20-slot authority. Listener claims do not enter microphone state and do not count toward 20.

## Deploy

No deployment is performed automatically:

```powershell
npm run deploy
```

Cloudflare prints the deployed URL only after successful deployment. Configure Flutter only with that printed URL.
