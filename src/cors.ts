export function allowedOrigins(value: string): string[] {
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isCorsAllowed(request: Request, allowed: string[]): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  return allowed.includes(origin);
}

export function corsHeaders(request: Request, allowed: string[]): Headers {
  const headers = new Headers();
  const origin = request.headers.get("Origin");
  if (origin && allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Max-Age", "86400");
  return headers;
}
