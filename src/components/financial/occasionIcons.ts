import { Baby, Cake, Gift, Heart, Snowflake, type LucideIcon } from "lucide-react";
import type { GiftOccasion } from "@/lib/gifts";

export const OCCASION_ICONS: Record<GiftOccasion, LucideIcon> = {
  birthday: Cake,
  holiday: Snowflake,
  baby_shower: Baby,
  just_because: Heart,
  other: Gift,
};
