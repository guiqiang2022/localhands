import type { Period } from "@/lib/domain/types";

export function slotLockId(
  providerId: string,
  date: string,
  period: Period,
): string {
  return `${providerId}__${date}__${period}`;
}

export function bookerLockId(
  bookerId: string,
  date: string,
  period: Period,
): string {
  return `${bookerId}__${date}__${period}`;
}
