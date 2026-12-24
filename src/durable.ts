export interface MicState {
  slots: (string | null)[];
  users: Record<string, number>;
}

export function createMicState(): MicState {
  return { slots: Array<string | null>(20).fill(null), users: {} };
}

export function claimMic(state: MicState, uid: string, slot: number):
  { ok: true; state: MicState } | { ok: false; status: number; message: string } {
  if (!Number.isInteger(slot) || slot < 0 || slot > 19) {
    return { ok: false, status: 400, message: "Microphone slot must be between 0 and 19." };
  }
  if (state.slots[slot] !== null) {
    return { ok: false, status: 409, message: "Microphone slot is occupied." };
  }
  const speakerCount = state.slots.filter((uidValue) => uidValue !== null).length;
  if (speakerCount >= 20) {
    return { ok: false, status: 409, message: "All 20 microphone slots are occupied." };
  }
  const existingSlot = state.users[uid];
  if (existingSlot !== undefined) state.slots[existingSlot] = null;
  state.slots[slot] = uid;
  state.users[uid] = slot;
  return { ok: true, state };
}

export function releaseMic(state: MicState, uid: string): MicState {
  const slot = state.users[uid];
  if (slot !== undefined) state.slots[slot] = null;
  delete state.users[uid];
  return state;
}

export class MicrophoneRoom implements DurableObject {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    let micState = await this.state.storage.get<MicState>("state") || createMicState();
    const body = await request.json() as { uid?: string; slot?: number };
    const uid = body.uid;
    if (!uid) return Response.json({ error: "Authenticated uid is required." }, { status: 400 });

    if (url.pathname.endsWith("/claim")) {
      const result = claimMic(micState, uid, body.slot ?? -1);
      if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
      micState = result.state;
      await this.state.storage.put("state", micState);
      return Response.json({ ok: true, slot: body.slot, speakerCount: micState.slots.filter(Boolean).length });
    }

    micState = releaseMic(micState, uid);
    await this.state.storage.put("state", micState);
    return Response.json({ ok: true });
  }
}

export class RateLimiter implements DurableObject {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const now = Date.now();
    const current = await this.state.storage.get<{ count: number; resetAt: number }>("limit");
    if (!current || current.resetAt <= now) {
      await this.state.storage.put("limit", { count: 1, resetAt: now + 60_000 });
      return Response.json({ allowed: true });
    }
    if (current.count >= 60) return Response.json({ allowed: false, retryAt: current.resetAt }, { status: 429 });
    await this.state.storage.put("limit", { count: current.count + 1, resetAt: current.resetAt });
    return Response.json({ allowed: true });
  }
}
