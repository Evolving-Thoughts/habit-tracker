import { describe, expect, it } from "vitest";
import { campaignChoices } from "./campaign-style";

describe("campaignChoices", () => {
  it("names look, weekly goal and target date in words", () => {
    expect(campaignChoices("berry", "book", "6", "2027-07-03")).toBe(
      "Beere · Buch · 6 Std. pro Woche · bis 3. Juli",
    );
    expect(campaignChoices(null, null, "2.5")).toBe("2,5 Std. pro Woche");
    expect(campaignChoices(null, null, "", "")).toBe("");
  });
});
