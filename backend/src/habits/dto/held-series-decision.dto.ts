import { IsIn } from 'class-validator';
import { HELD_DECISIONS, type HeldDecision } from '../progress/progress-rules';

/**
 * POST /habits/:id/held-series: keep the held series by the easier level
 * that holds it, let it end, or switch to strength.
 */
export class HeldSeriesDecisionDto {
  @IsIn(HELD_DECISIONS)
  readonly decision!: HeldDecision;
}
