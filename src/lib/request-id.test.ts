import { describe, expect, it } from "vitest";

import { requestIdFrom } from "./request-id";

describe("requestIdFrom", () => {
  it("keeps only a well formed id", () => {
    expect(requestIdFrom("0191C2E0-1111-7000-8000-000000000001")).toBe(
      "0191c2e0-1111-7000-8000-000000000001",
    );
    expect(requestIdFrom("x'; DROP TABLE")).toBeNull();
    expect(requestIdFrom("")).toBeNull();
    expect(requestIdFrom(null)).toBeNull();
  });
});
