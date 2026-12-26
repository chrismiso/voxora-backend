import { verifyFirebaseToken } from "./auth";
import { allowedOrigins, corsHeaders, isCorsAllowed } from "./cors";
import { MicrophoneRoom, RateLimiter } from "./durable";
import type { Env } from "./env";
import { validateRoomAccess } from "./firestore";
import { createUserSig, USER_SIG_EXPIRY_SECONDS } from "./trtc";

export { MicrophoneRoom, RateLimiter };

const SDK_APP_ID = 20052217;

function json(body: unknown, status = 200, headers?: Headers): Response {
  const responseHeaders = headers || new Headers();
  responseHeaders.set("Content-Type", "application/json");
  return Response.json(body, { status, headers: responseHeaders });
}

function bearerToken(request: Request): string | null {
  const match = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i);
  return match?.[1].trim() || null;
}

async function withCors(response: Response, headers: Headers): Promise<Response> {
  const responseHeaders = new Headers(response.headers);
  headers.forEach((value, key) => {
    if (key.toLowerCase() !== "content-type") responseHeaders.set(key, value);
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: responseHeaders,
  });
}

async function checkRateLimit(env: Env, uid: string): Promise<Response | null> {
  const stub = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(uid));
  const result = await stub.fetch("https://rate.internal/check");
  if (result.ok) return null;
  return json({ error: "Rate limit exceeded." }, 429);
}

async function authenticatedUid(request: Request, env: Env): Promise<string> {
  if (!env.FIREBASE_PROJECT_ID) throw new Error("FIREBASE_PROJECT_ID is not configured.");
  const token = bearerToken(request);
  if (!token) throw new Error("unauthorized");
  try {
    return (await verifyFirebaseToken(token, env.FIREBASE_PROJECT_ID)).uid;
  } catch {
    throw new Error("unauthorized");
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origins = allowedOrigins(env.CORS_ALLOWED_ORIGINS || "");
    const headers = corsHeaders(request, origins);
    if (!isCorsAllowed(request, origins)) {
      return json({ error: "Origin not allowed." }, 403, headers);
    }

    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      return json({ error: "Method not allowed." }, 405, headers);
    }

    try {
      const uid = await authenticatedUid(request, env);
      const rateLimitResponse = await checkRateLimit(env, uid);
      if (rateLimitResponse) {
        return new Response(rateLimitResponse.body, {
          status: rateLimitResponse.status,
          headers: headers,
        });
      }

      if (url.pathname === "/trtc/credentials") {
        const body = await request.json() as { roomId?: unknown };
        if (!Number.isInteger(body.roomId) || (body.roomId as number) < 1) {
          return json({ error: "A positive numeric roomId is required." }, 400, headers);
        }
        const roomId = body.roomId as number;
        const access = await validateRoomAccess(
          env.FIREBASE_PROJECT_ID,
          env.FIREBASE_SERVICE_ACCOUNT_JSON,
          roomId,
          uid,
        );
        if (!access.allowed) {
          return json({ error: access.message || "Room access denied." }, access.status, headers);
        }
        if (!env.TRTC_SDK_SECRET_KEY) {
          return json({ error: "TRTC backend is not configured." }, 500, headers);
        }
        const userSig = createUserSig(env.TRTC_SDK_SECRET_KEY, uid);
        const expiresAt = new Date(
          Date.now() + USER_SIG_EXPIRY_SECONDS * 1000,
        ).toISOString();
        return json({ sdkAppId: SDK_APP_ID, userId: uid, userSig, expiresAt }, 200, headers);
      }

      const micClaim = url.pathname.match(/^\/trtc\/rooms\/(\d+)\/microphones\/claim$/);
      const micRelease = url.pathname.match(/^\/trtc\/rooms\/(\d+)\/microphones\/release$/);
      if (micClaim || micRelease) {
        const roomId = Number((micClaim || micRelease)?.[1]);
        const access = await validateRoomAccess(
          env.FIREBASE_PROJECT_ID,
          env.FIREBASE_SERVICE_ACCOUNT_JSON,
          roomId,
          uid,
        );
        if (!access.allowed) {
          return json({ error: access.message || "Room access denied." }, access.status, headers);
        }
        const body = await request.json() as { role?: string; slot?: number };
        if (micRelease) {
          const stub = env.MIC_ROOMS.get(env.MIC_ROOMS.idFromName(String(roomId)));
          return withCors(await stub.fetch("https://mic.internal/release", {
            method: "POST",
            body: JSON.stringify({ uid }),
          }), headers);
        }
        if (body.role === "listener") {
          return json({ ok: true, role: "listener", countsTowardSpeakerLimit: false }, 200, headers);
        }
        if (body.role !== "speaker") {
          return json({ error: "role must be speaker or listener." }, 400, headers);
        }
        const stub = env.MIC_ROOMS.get(env.MIC_ROOMS.idFromName(String(roomId)));
        return withCors(await stub.fetch("https://mic.internal/claim", {
          method: "POST",
          body: JSON.stringify({ uid, slot: body.slot }),
        }), headers);
      }

      return json({ error: "Not found." }, 404, headers);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "unauthorized") {
        return json({ error: "Firebase ID token is required." }, 401, headers);
      }
      console.error("Vexora Worker error", {
        message,
        name: error instanceof Error ? error.name : typeof error,
        pathname: url.pathname,
      });
      let code = "INTERNAL_ERROR";
      if (message.includes("authenticate to Google") ||
          message.includes("Google APIs")) code = "SERVICE_ACCOUNT_AUTH_FAILED";
      if (message.includes("room") || message.includes("Firestore")) code = "ROOM_LOOKUP_FAILED";
      if (message.includes("TRTC")) code = "TRTC_SIGNING_FAILED";
      return json({
        error: "Request failed.",
        code,
      }, 500, headers);
    }
  },
};
