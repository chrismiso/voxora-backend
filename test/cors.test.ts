import { describe, expect, it } from "vitest";
import { isCorsAllowed } from "../src/cors";

describe("CORS", () => {
  it("allows native clients with no Origin", () => {
    expect(isCorsAllowed(new Request("https://worker.example"), ["https://app.example"])).toBe(true);
  });

  it("allows only configured origins", () => {
    expect(isCorsAllowed(new Request("https://worker.example", {
      headers: { Origin: "https://app.example" },
    }), ["https://app.example"])).toBe(true);
    expect(isCorsAllowed(new Request("https://worker.example", {
      headers: { Origin: "https://evil.example" },
    }), ["https://app.example"])).toBe(false);
  });
});
