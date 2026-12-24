interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let accessTokenCache: { token: string; expiresAt: number } | null = null;

async function getAccessToken(serviceAccountJson: string): Promise<string> {
  if (accessTokenCache && accessTokenCache.expiresAt > Date.now() + 60_000) {
    return accessTokenCache.token;
  }

  const account = JSON.parse(serviceAccountJson) as ServiceAccount;
  const { SignJWT, importPKCS8 } = await import("jose");
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(account.private_key, "RS256");
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/datastore",
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience(account.token_uri || "https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const response = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error("Unable to authenticate to Google APIs.");
  const result = await response.json() as { access_token: string; expires_in: number };
  accessTokenCache = {
    token: result.access_token,
    expiresAt: Date.now() + result.expires_in * 1000,
  };
  return result.access_token;
}

function firestoreValue(value: unknown): unknown {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if ("stringValue" in record) return record.stringValue;
  if ("booleanValue" in record) return record.booleanValue;
  if ("arrayValue" in record) {
    const array = (record.arrayValue as { values?: unknown[] }).values || [];
    return array.map(firestoreValue);
  }
  return undefined;
}

export async function validateRoomAccess(
  projectId: string,
  serviceAccountJson: string,
  roomId: number,
  uid: string,
): Promise<{ allowed: boolean; status: number; message?: string }> {
  const token = await getAccessToken(serviceAccountJson);
  const roomUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/rooms/${roomId}`;
  const roomResponse = await fetch(roomUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (roomResponse.status === 404) {
    return { allowed: false, status: 404, message: "Room not found." };
  }
  if (!roomResponse.ok) {
    throw new Error("Unable to read room.");
  }

  const room = await roomResponse.json() as { fields?: Record<string, unknown> };
  const fields = room.fields || {};
  const status = firestoreValue(fields.status);
  if (status && status !== "active") {
    return { allowed: false, status: 403, message: "Room is not active." };
  }

  const access = firestoreValue(fields.access);
  if (access === "public" || access === undefined) return { allowed: true, status: 200 };

  const hostUid = firestoreValue(fields.hostUid);
  const allowedUsers = firestoreValue(fields.allowedUsers);
  if (hostUid === uid ||
      (Array.isArray(allowedUsers) && allowedUsers.includes(uid))) {
    return { allowed: true, status: 200 };
  }

  const memberUrl = `${roomUrl}/members/${encodeURIComponent(uid)}`;
  const memberResponse = await fetch(memberUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (memberResponse.ok) return { allowed: true, status: 200 };
  return { allowed: false, status: 403, message: "Room access denied." };
}
