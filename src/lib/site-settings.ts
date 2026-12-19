import { siteConfig } from "@/lib/site-config";
import { supabase } from "../../lib/supabase";
import type { SiteSettingsRow } from "../../lib/database.types";

export type SiteSettings = {
  announcement_banner: string;
  hero_title: string;
  hero_subtitle: string;
  support_phone: string;
  telegram_url: string;
  payment_instructions: string;
};

// Fallbacks keep the site working even when the table is empty or unreadable.
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  announcement_banner: "",
  hero_title: "ዛሬ የአንተ ቀን ሊሆን ይችላል!",
  hero_subtitle:
    "አሁኑኑ ቁጥርህን ምረጥና በቀላሉ በቴሌብር ወይም በባንክ ክፈል።",
  support_phone: siteConfig.supportPhone,
  telegram_url: siteConfig.telegramUrl,
  payment_instructions: "",
};

function firstNonEmpty(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}

// Merges a (possibly partial) settings row over the defaults.
export function normalizeSiteSettings(
  row: Partial<SiteSettingsRow> | null | undefined,
): SiteSettings {
  if (!row) return DEFAULT_SITE_SETTINGS;
  return {
    announcement_banner:
      typeof row.announcement_banner === "string"
        ? row.announcement_banner.trim()
        : "",
    hero_title: firstNonEmpty(row.hero_title, DEFAULT_SITE_SETTINGS.hero_title),
    hero_subtitle: firstNonEmpty(
      row.hero_subtitle,
      DEFAULT_SITE_SETTINGS.hero_subtitle,
    ),
    support_phone: firstNonEmpty(
      row.support_phone,
      DEFAULT_SITE_SETTINGS.support_phone,
    ),
    telegram_url: firstNonEmpty(
      row.telegram_url,
      DEFAULT_SITE_SETTINGS.telegram_url,
    ),
    payment_instructions: firstNonEmpty(
      row.payment_instructions,
      DEFAULT_SITE_SETTINGS.payment_instructions,
    ),
  };
}

// Reads the singleton settings row, falling back to defaults on any failure.
export async function loadSiteSettings(): Promise<SiteSettings> {
  try {
    const { data, error } = await supabase
      .from("site_settings")
      .select(
        "id, announcement_banner, hero_title, hero_subtitle, support_phone, telegram_url, payment_instructions, updated_at",
      )
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return DEFAULT_SITE_SETTINGS;
    return normalizeSiteSettings(data as SiteSettingsRow);
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}
