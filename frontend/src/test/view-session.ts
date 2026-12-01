import { vi } from "vitest";
import { computed, shallowReactive, type Ref } from "vue";
import { VIEW_SESSION, type ViewSession } from "../composables/useViewSession";
import { useWrites } from "../composables/useWrites";

/**
 * A view's session as far as its components use it, to mount one alone:
 * their writes reload through `reload`, their holds are kept and read by
 * `held`. Hand `provide` to `mount`'s `global`.
 */
export function aViewSession() {
  const reload = vi.fn(() => Promise.resolve());
  const holds = shallowReactive(new Set<() => boolean>());
  const session = {
    childWrites: (error: Ref<string | null>) => {
      const writes = useWrites(reload, error);
      holds.add(() => writes.busy.value);
      return writes;
    },
    holdWhile: (condition: () => boolean) => holds.add(condition),
    held: computed(() => [...holds].some((condition) => condition())),
    applied: vi.fn(() => reload()),
  } as unknown as ViewSession;
  return {
    session,
    reload,
    provide: { [VIEW_SESSION as symbol]: session },
  };
}
