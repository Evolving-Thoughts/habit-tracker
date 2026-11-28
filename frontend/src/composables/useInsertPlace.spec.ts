import { describe, expect, it } from "vitest";
import { useInsertPlace } from "./useInsertPlace";

describe("useInsertPlace", () => {
  it("puts new quests at the end until the device chose the head", () => {
    const first = useInsertPlace();
    expect(first.place.value).toBe("bottom");
    first.choose("top");
    expect(useInsertPlace().place.value).toBe("top");
    expect(localStorage.getItem("quickAdd:place")).toBe("top");
    first.choose("bottom");
    expect(localStorage.getItem("quickAdd:place")).toBe("bottom");
  });
});
