import { request } from "./http";
import type {
  CampaignMoment,
  CampaignReview,
  CelebrationSettings,
  CelebrationSettingsInput,
  CelebrationsToday,
  ClaimMoments,
  DayOccasion,
} from "../types/celebrations";

/** Celebrations and the work goal per day (docs/celebrations.md). */
export function getCelebrationSettings(
  signal?: AbortSignal,
): Promise<CelebrationSettings> {
  return request<CelebrationSettings>("/celebrations/settings", { signal });
}

export function saveCelebrationSettings(
  change: CelebrationSettingsInput,
): Promise<CelebrationSettings> {
  return request<CelebrationSettings>("/celebrations/settings", {
    method: "PUT",
    body: JSON.stringify(change),
  });
}

export function getCelebrationsToday(
  signal?: AbortSignal,
): Promise<CelebrationsToday> {
  return request<CelebrationsToday>("/celebrations/today", { signal });
}

/** Marks the due moments as shown; only `claimed` is this device's to show. */
export function claimMoments(occasions: DayOccasion[]): Promise<ClaimMoments> {
  return request<ClaimMoments>("/celebrations/claim", {
    method: "POST",
    body: JSON.stringify({ occasions }),
  });
}

/** A completed campaign: its moment once, its look back always. */
export function claimCampaignMoment(
  campaignId: number,
): Promise<CampaignMoment> {
  return request<CampaignMoment>(`/celebrations/campaigns/${campaignId}`, {
    method: "POST",
  });
}

export function getCampaignReview(
  campaignId: number,
  signal?: AbortSignal,
): Promise<CampaignReview> {
  return request<CampaignReview>(
    `/celebrations/campaigns/${campaignId}/review`,
    { signal },
  );
}
