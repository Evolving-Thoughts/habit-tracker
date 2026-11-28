import { describe, expect, it } from "vitest";
import { resetDeviceChoices } from "./device-choice";
import {
  VOICE_INPUT_STORAGE_KEY,
  parseVoiceInput,
  useVoiceInputSettings,
} from "./useVoiceInputSettings";

describe("voice input settings", () => {
  it("is on by default", () => {
    expect(useVoiceInputSettings().settings.value).toEqual({ enabled: true });
  });

  it("stores the switch on this device and shares it", () => {
    useVoiceInputSettings().update({ enabled: false });
    expect(useVoiceInputSettings().settings.value.enabled).toBe(false);
    expect(
      JSON.parse(localStorage.getItem(VOICE_INPUT_STORAGE_KEY) ?? "null"),
    ).toEqual({ enabled: false });
    resetDeviceChoices();
    expect(useVoiceInputSettings().settings.value.enabled).toBe(false);
  });

  it.each([null, "", [], { enabled: "no" }, {}])(
    "reads %j as nothing stored",
    (value) => {
      expect(parseVoiceInput(value)).toBeUndefined();
    },
  );
});
