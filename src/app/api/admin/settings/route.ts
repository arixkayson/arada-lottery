import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { normalizeSiteSettings } from "@/lib/site-settings";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { SiteSettingsRow } from "../../../../../lib/database.types";

type SettingsBody = {
  announcement_banner?: unknown;
  hero_title?: unknown;
  hero_subtitle?: unknown;
  support_phone?: unknown;
  telegram_url?: unknown;
  payment_instructions?: unknown;
};

// Trims optional text and turns empty strings into null so fallbacks apply.
function optionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function isValidPhone(value: string) {
  return /^\+?[\d\s()-]{6,20}$/.test(value);
}

function isValidUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

export async function GET(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("site_settings")
      .select(
        "id, announcement_banner, hero_title, hero_subtitle, support_phone, telegram_url, payment_instructions, updated_at",
      )
      .eq("id", 1)
      .maybeSingle();
    if (error) return jsonNoStore({ error: error.message }, 500);
    return jsonNoStore({
      settings: normalizeSiteSettings((data ?? null) as SiteSettingsRow | null),
    });
  } catch (error) {
    console.error("Could not load site settings.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load site settings.",
      },
      500,
    );
  }
}

export async function POST(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  const body = parsed as SettingsBody;

  const supportPhone = optionalText(body.support_phone, 32);
  const telegramUrl = optionalText(body.telegram_url, 300);

  if (supportPhone && !isValidPhone(supportPhone)) {
    return jsonNoStore({ error: "Enter a valid support phone number." }, 400);
  }
  if (telegramUrl && !isValidUrl(telegramUrl)) {
    return jsonNoStore(
      { error: "Enter a Telegram link starting with http(s)://" },
      400,
    );
  }

  const payload = {
    announcement_banner: optionalText(body.announcement_banner, 500),
    hero_title: optionalText(body.hero_title, 200),
    hero_subtitle: optionalText(body.hero_subtitle, 400),
    support_phone: supportPhone,
    telegram_url: telegramUrl,
    payment_instructions: optionalText(body.payment_instructions, 2000),
    updated_at: new Date().toISOString(),
  };

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("site_settings")
      .upsert({ id: 1, ...payload })
      .select(
        "id, announcement_banner, hero_title, hero_subtitle, support_phone, telegram_url, payment_instructions, updated_at",
      )
      .maybeSingle();
    if (error) return jsonNoStore({ error: error.message }, 500);
    return jsonNoStore({
      ok: true,
      settings: normalizeSiteSettings((data ?? null) as SiteSettingsRow | null),
    });
  } catch (error) {
    console.error("Could not save site settings.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not save site settings.",
      },
      500,
    );
  }
}
