import { request } from "./http";
import type { PostponeSettings } from "../types/postpone";
import type { TodoResponse } from "../types/todo";

/** Often postponed quests (docs/postponed-quests.md). */
export function getPostponeSettings(
  signal?: AbortSignal,
): Promise<PostponeSettings> {
  return request<PostponeSettings>("/postpone-settings", { signal });
}

/** "Bei oft verschobenen Quests nachfragen" in Einstellungen. */
export function savePostponeSettings(
  askOnPostpone: boolean,
): Promise<PostponeSettings> {
  return request<PostponeSettings>("/postpone-settings", {
    method: "PUT",
    body: JSON.stringify({ askOnPostpone }),
  });
}

/** The question was answered: it waits for three more postponements. */
export function answerPostpone(todoId: number): Promise<void> {
  return request<void>(`/todos/${todoId}/postpone-answer`, { method: "POST" });
}

/** "Rückgängig" after a delete: the quest and what went with it come back. */
export function restoreTodo(todoId: number): Promise<TodoResponse> {
  return request<TodoResponse>(`/todos/${todoId}/restore`, { method: "POST" });
}
