import { IsBoolean } from 'class-validator';
import type { HintId } from './hint-ids';

/** PUT /hint-settings: the switch "Hinweise zeigen". */
export class SaveHintSettingsDto {
  @IsBoolean()
  readonly enabled!: boolean;
}

/** Every hint answer: the switch and what this person has tapped away. */
export type HintsResponse = {
  /** "Hinweise zeigen"; on until switched off. */
  enabled: boolean;
  /** The hints this person tapped "Verstanden" on, in catalog order. */
  acknowledged: HintId[];
};
