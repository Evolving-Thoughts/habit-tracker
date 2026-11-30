import { BadRequestException, ConflictException } from '@nestjs/common';

/** Why a pure rule refuses a change: 400 for a malformed ask, 409 for a rule. */
export type Refusal = { status: 400 | 409; message: string };

export function isRefusal(value: unknown): value is Refusal {
  return typeof value === 'object' && value !== null && 'status' in value;
}

/** Throws the refusal as its HTTP error; nothing without one. */
export function refuseIf(refusal: Refusal | null): void {
  if (!refusal) return;
  throw refusal.status === 400
    ? new BadRequestException(refusal.message)
    : new ConflictException(refusal.message);
}

/** The value a pure rule answered, or its refusal thrown as its HTTP error. */
export function unlessRefused<T>(answer: T | Refusal): T {
  if (isRefusal(answer)) refuseIf(answer);
  return answer as T;
}
