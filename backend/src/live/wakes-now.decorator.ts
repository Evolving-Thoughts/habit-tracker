import { SetMetadata } from '@nestjs/common';

export const WAKES_NOW = 'live:wakesNow';

/**
 * A write whose result the phone shows at once (the stopwatch notification):
 * it wakes the phone without the usual wait for more changes.
 */
export const WakesNow = () => SetMetadata(WAKES_NOW, true);
