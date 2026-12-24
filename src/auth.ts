import { importX509, jwtVerify } from "jose";

const certUrl =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let certCache: Record<string, string> | null = null;

async function fetchCerts(force = false): Promise<Record<string, string>> {
  if (certCache && !force) return certCache;
  const response = await fetch(certUrl, { cf: { cacheTtl: 300 } as RequestInitCfProperties });
  if (!response.ok) throw new Error("Unable to fetch Firebase signing keys.");
  certCache = await response.json() as Record<string, string>;
  return certCache;
}

async function verifyWithCerts(token: string, projectId: string, certs: Record<string, string>) {
  const encodedHeader = token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
  const paddedHeader = encodedHeader + "=".repeat((4 - (encodedHeader.length % 4)) % 4);
  const header = JSON.parse(
    new TextDecoder().decode(Uint8Array.from(atob(paddedHeader), (c) => c.charCodeAt(0))),
  );
  const certificate = certs[header.kid];
  if (!certificate) return null;
  const key = await importX509(certificate, "RS256");
  const { payload } = await jwtVerify(token, key, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  return payload;
}

export async function verifyFirebaseToken(
  token: string,
  projectId: string,
): Promise<{ uid: string }> {
  let payload = await verifyWithCerts(token, projectId, await fetchCerts());
  if (!payload) {
    payload = await verifyWithCerts(token, projectId, await fetchCerts(true));
  }
  if (!payload) throw new Error("Firebase signing key is unavailable.");

  const uid = payload.sub;
  if (typeof uid !== "string" || uid.length === 0) {
    throw new Error("Firebase token subject is missing.");
  }
  return { uid };
}
