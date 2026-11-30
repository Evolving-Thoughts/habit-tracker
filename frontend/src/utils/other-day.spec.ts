import { describe, expect, it } from "vitest";
import { relationLabel } from "./other-day";

describe("relationLabel", () => {
  it("names the days next to today in words, the rest by distance", () => {
    expect(relationLabel("2026-11-25", "2026-11-25")).toBeNull();
    expect(relationLabel("2026-11-24", "2026-11-25")).toBe("Gestern");
    expect(relationLabel("2026-11-26", "2026-11-25")).toBe("Morgen");
    expect(relationLabel("2026-11-23", "2026-11-25")).toBe("Vorgestern");
    expect(relationLabel("2026-11-27", "2026-11-25")).toBe("Übermorgen");
    expect(relationLabel("2026-11-30", "2026-11-25")).toBe("in 5 Tagen");
    expect(relationLabel("2026-11-20", "2026-11-25")).toBe("vor 5 Tagen");
  });

  it("counts across a change of the clocks", () => {
    expect(relationLabel("2027-03-29", "2027-03-27")).toBe("Übermorgen");
  });
});
