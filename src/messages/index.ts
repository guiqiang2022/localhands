import type { Locale } from "@/lib/domain/types";
import { en, type Messages } from "./en";
import { zh } from "./zh";

export type { Messages };

export function getMessages(locale: Locale): Messages {
  return locale === "zh" ? zh : en;
}
