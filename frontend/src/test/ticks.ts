import { config } from "@vue/test-utils";
import { afterEach, beforeEach } from "vitest";
import { effectScope, type EffectScope } from "vue";
import {
  createTicksController,
  TICKS,
  type TicksController,
} from "../composables/useTicks";

/**
 * The app's ticks controller (TicksProvider) for every mount of a spec, a
 * fresh one per test. A view spec checks what reached it (`undo`,
 * `question`) and answers through it; the dialog and the toast themselves
 * have their spec in useTicks.spec.ts.
 */
export function provideTestTicks(): { readonly controller: TicksController } {
  const current = {} as { controller: TicksController };
  let scope: EffectScope | undefined;
  beforeEach(() => {
    scope = effectScope();
    current.controller = scope.run(createTicksController)!;
    config.global.provide = {
      ...config.global.provide,
      [TICKS as symbol]: current.controller,
    };
  });
  afterEach(() => {
    scope?.stop();
    const rest: Record<symbol, unknown> = { ...config.global.provide };
    delete rest[TICKS as symbol];
    config.global.provide = rest;
  });
  return current;
}
