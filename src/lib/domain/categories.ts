import type { Locale } from "./types";

export const CATEGORY_IDS = [
  "cleaning",
  "handyman",
  "gardening",
  "moving",
  "painting",
  "pet-care",
  "tutoring",
  "beauty",
  "cooking",
  "other",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export const CATEGORY_LABELS: Record<
  Locale,
  Record<CategoryId, string>
> = {
  en: {
    cleaning: "Home cleaning",
    handyman: "Handyman",
    gardening: "Gardening",
    moving: "Moving help",
    painting: "Painting",
    "pet-care": "Pet care",
    tutoring: "Tutoring",
    beauty: "Beauty & nails",
    cooking: "Personal chef",
    other: "Something else",
  },
  zh: {
    cleaning: "居家清洁",
    handyman: "维修安装",
    gardening: "园艺绿化",
    moving: "搬运帮手",
    painting: "粉刷修补",
    "pet-care": "宠物照看",
    tutoring: "课业辅导",
    beauty: "美发美甲",
    cooking: "私厨上门",
    other: "其他服务",
  },
};

export function categoryLabel(locale: Locale, id: CategoryId): string {
  return CATEGORY_LABELS[locale][id];
}
