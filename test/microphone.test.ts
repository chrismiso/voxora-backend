import { describe, expect, it } from "vitest";
import { claimMic, createMicState, releaseMic } from "../src/durable";

describe("microphone slots", () => {
  it("enforces exactly 20 speaker positions", () => {
    let state = createMicState();
    for (let slot = 0; slot < 20; slot++) {
      const result = claimMic(state, `user-${slot}`, slot);
      expect(result.ok).toBe(true);
      if (result.ok) state = result.state;
    }
    expect(claimMic(state, "user-20", 0).ok).toBe(false);
  });

  it("does not count listeners and releases speakers", () => {
    let state = createMicState();
    const claimed = claimMic(state, "speaker", 3);
    expect(claimed.ok).toBe(true);
    if (claimed.ok) state = claimed.state;
    expect(state.slots.filter(Boolean)).toHaveLength(1);
    state = releaseMic(state, "speaker");
    expect(state.slots[3]).toBeNull();
  });
});
