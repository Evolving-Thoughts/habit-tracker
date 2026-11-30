import { request } from "./http";
import type {
  Absence,
  CreateAbsenceInput,
  UpdateAbsenceInput,
} from "../types/absence";

/** Auszeiten (docs/streaks.md › Auszeit): all, the latest start first. */
export function getAbsences(): Promise<Absence[]> {
  return request<Absence[]>("/absences");
}

export function createAbsence(input: CreateAbsenceInput): Promise<Absence> {
  return request<Absence>("/absences", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** A new last day: yesterday ends a running one early. */
export function updateAbsence(
  id: number,
  input: UpdateAbsenceInput,
): Promise<Absence> {
  return request<Absence>(`/absences/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteAbsence(id: number): Promise<void> {
  return request<void>(`/absences/${id}`, { method: "DELETE" });
}
