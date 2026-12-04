import { BadRequestException } from '@nestjs/common';

/**
 * The colours and icons a campaign can store, as keys; categories pick
 * from the same colours. The frontend keeps the same lists in
 * `types/campaign.ts`; the contract check holds them in step. The first
 * eight colours are the core set that stays apart under every kind of
 * colour blindness; every key stored before the larger palette is still in it.
 */
export const CAMPAIGN_COLORS = [
  'indigo',
  'navy',
  'ochre',
  'pine',
  'berry',
  'plum',
  'teal',
  'walnut',
  'moss',
  'sage',
  'sky',
  'slate',
  'heather',
  'wine',
  'olive',
  'lilac',
] as const;

export const CAMPAIGN_ICONS = [
  'book',
  'code',
  'dumbbell',
  'heart',
  'home',
  'briefcase',
  'graduation',
  'music',
  'leaf',
  'money',
  'wrench',
  'pen',
  'camera',
  'globe',
  'star',
  'flag',
  'bike',
  'coffee',
  'plane',
  'palette',
  'mountain',
  'moon',
  'people',
  'chat',
  'bulb',
  'trophy',
  'pot',
  'gamepad',
  'paw',
  'laptop',
  'map',
  'drop',
] as const;

export type CampaignColor = (typeof CAMPAIGN_COLORS)[number];
export type CampaignIcon = (typeof CAMPAIGN_ICONS)[number];

/** Up to 100 hours a week, in minutes. */
export const MAX_WEEKLY_TARGET_MINUTES = 6000;

/** A target date is an event one works towards or a deadline to meet. */
export const CAMPAIGN_TARGET_KINDS = ['event', 'deadline'] as const;
export type CampaignTargetKind = (typeof CAMPAIGN_TARGET_KINDS)[number];

/** What only a campaign (a todo without parent) may carry. */
export type CampaignFields = {
  weeklyTargetMinutes: number | null;
  color: CampaignColor | null;
  icon: CampaignIcon | null;
  targetDate: string | null;
  targetKind: CampaignTargetKind | null;
};

export const NO_CAMPAIGN_FIELDS: CampaignFields = {
  weeklyTargetMinutes: null,
  color: null,
  icon: null,
  targetDate: null,
  targetKind: null,
};

export const hasCampaignFields = (todo: CampaignFields): boolean =>
  todo.weeklyTargetMinutes !== null ||
  todo.color !== null ||
  todo.icon !== null ||
  todo.targetDate !== null;

/**
 * A todo below another one is no campaign, so it carries none of these;
 * a target date and its kind come together or not at all.
 */
export function assertCampaignFields(
  todo: CampaignFields & { parentId: number | null },
): void {
  if ((todo.targetDate === null) !== (todo.targetKind === null))
    throw new BadRequestException(
      'Zieldatum und seine Art gibt es nur zusammen.',
    );
  if (todo.parentId !== null && hasCampaignFields(todo))
    throw new BadRequestException(
      'Wochenziel, Farbe, Symbol und Zieldatum gibt es nur für eine Kampagne.',
    );
}
