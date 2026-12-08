import { test as base, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { API_URL } from "./environment";
import { clearMailbox, mailToken } from "./mailbox";
import { browserEnv } from "./environment";
const run = promisify(execFile);
const script = fileURLToPath(
  new URL("../../backend/test/browser-e2e/reset.cjs", import.meta.url),
);
const reset = () =>
  run(process.execPath, [script], {
    env: { ...process.env, ...browserEnv },
    timeout: 10_000,
  });
// One shared DB -> one worker. Each test/retry/project gets a clean database and browser context.
export const test = base.extend<{
  isolatedDatabase: void;
  signedIn: boolean;
  /** Hints from research (docs/hints.md); off unless a test is about them. */
  hints: boolean;
  celebrations: boolean;
}>({
  signedIn: [true, { option: true }],
  hints: [false, { option: true }],
  // A moment covers the whole screen; specs that are not about it switch it off.
  celebrations: [false, { option: true }],
  isolatedDatabase: [
    async ({ request, context, signedIn, hints, celebrations }, use) => {
      // Only before a test, once the test before has closed its browser
      // context. A reset after a test raced its still open page and the API
      // work behind it (a deadlock, then a TRUNCATE killed after 10 s).
      await reset();
      await clearMailbox(request);
      if (signedIn) {
        const credentials = {
          email: "browser@example.test",
          password: "only-for-browser-tests",
        };
        expect(
          (
            await request.post(`${API_URL}/auth/register`, {
              data: credentials,
            })
          ).status(),
        ).toBe(202);
        const token = await mailToken(request, credentials.email, "verify");
        expect(
          (
            await request.post(`${API_URL}/auth/verify-email`, {
              data: { token },
            })
          ).status(),
        ).toBe(204);
        expect(
          (
            await request.post(`${API_URL}/auth/login`, { data: credentials })
          ).status(),
        ).toBe(200);
        await context.addCookies((await request.storageState()).cookies);
        if (!hints)
          expect(
            (
              await request.put(`${API_URL}/hint-settings`, {
                data: { enabled: false },
              })
            ).status(),
          ).toBe(200);
        if (!celebrations)
          expect(
            (
              await request.put(`${API_URL}/celebrations/settings`, {
                data: {
                  dayDone: false,
                  workGoalReached: false,
                  campaignDone: false,
                },
              })
            ).status(),
          ).toBe(200);
      }
      await use();
    },
    { auto: true },
  ],
});
export { expect };
