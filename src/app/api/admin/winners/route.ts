import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { maskEthiopianPhone } from "@/lib/phone-auth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type {
  DatabaseId,
  RecentWinnerRow,
} from "../../../../../lib/database.types";

type WinnerActionBody = {
  action?: unknown;
  winnerId?: unknown;
  phone?: unknown;
  prizeAmount?: unknown;
  roundName?: unknown;
  paid?: unknown;
  wonAt?: unknown;
};

const WINNER_SELECT =
  "id, phone_masked, prize_amount, round_name, paid, won_at, created_at";

function isDatabaseId(value: unknown): value is DatabaseId {
  return (
    (typeof value === "string" && value.trim().length > 0) ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// Stores a display-safe masked phone. Full numbers are masked server-side;
// values that are already masked (contain */• or are too short) pass through.
function normalizePhoneMask(value: unknown): string | null {
  if (!isNonEmptyString(value)) return null;
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length >= 6 && /^[\d\s+()-]+$/.test(trimmed)) {
    return maskEthiopianPhone(trimmed);
  }
  return trimmed.slice(0, 40);
}

function normalizePrizeAmount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function normalizeWonAt(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function GET(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("recent_winners")
      .select(WINNER_SELECT)
      .order("won_at", { ascending: false })
      .limit(200);
    if (error) return jsonNoStore({ error: error.message }, 500);
    return jsonNoStore({ winners: data ?? [] });
  } catch (error) {
    console.error("Could not load recent winners.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load recent winners.",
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
  const body = parsed as WinnerActionBody;

  try {
    const supabase = createSupabaseAdminClient();

    if (body.action === "create") {
      const phoneMasked = normalizePhoneMask(body.phone);
      const prizeAmount = normalizePrizeAmount(body.prizeAmount);
      if (!phoneMasked || prizeAmount === null) {
        return jsonNoStore(
          { error: "Enter a valid phone number and prize amount." },
          400,
        );
      }
      const { error } = await supabase.from("recent_winners").insert({
        phone_masked: phoneMasked,
        prize_amount: prizeAmount,
        round_name: isNonEmptyString(body.roundName)
          ? body.roundName.trim().slice(0, 120)
          : null,
        paid: body.paid === true,
        won_at: normalizeWonAt(body.wonAt) ?? new Date().toISOString(),
      });
      if (error) return jsonNoStore({ error: error.message }, 500);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true }, 201);
    }

    if (
      !isDatabaseId(body.winnerId) ||
      (body.action !== "update" &&
        body.action !== "delete" &&
        body.action !== "togglePaid")
    ) {
      return jsonNoStore({ error: "Invalid winner action." }, 400);
    }

    if (body.action === "delete") {
      const { data, error } = await supabase
        .from("recent_winners")
        .delete()
        .eq("id", body.winnerId)
        .select("id")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Winner not found." }, 404);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true });
    }

    if (body.action === "togglePaid") {
      if (typeof body.paid !== "boolean") {
        return jsonNoStore({ error: "Invalid paid flag." }, 400);
      }
      const { data, error } = await supabase
        .from("recent_winners")
        .update({ paid: body.paid })
        .eq("id", body.winnerId)
        .select("id")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Winner not found." }, 404);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true, paid: body.paid });
    }

    // action === "update"
    const updates: Partial<RecentWinnerRow> = {};
    if (body.phone !== undefined) {
      const phoneMasked = normalizePhoneMask(body.phone);
      if (!phoneMasked) {
        return jsonNoStore({ error: "Enter a valid phone number." }, 400);
      }
      updates.phone_masked = phoneMasked;
    }
    if (body.prizeAmount !== undefined) {
      const prizeAmount = normalizePrizeAmount(body.prizeAmount);
      if (prizeAmount === null) {
        return jsonNoStore({ error: "Enter a valid prize amount." }, 400);
      }
      updates.prize_amount = prizeAmount;
    }
    if (body.roundName !== undefined) {
      updates.round_name = isNonEmptyString(body.roundName)
        ? body.roundName.trim().slice(0, 120)
        : null;
    }
    if (body.paid !== undefined) {
      if (typeof body.paid !== "boolean") {
        return jsonNoStore({ error: "Invalid paid flag." }, 400);
      }
      updates.paid = body.paid;
    }
    if (body.wonAt !== undefined) {
      const wonAt = normalizeWonAt(body.wonAt);
      if (!wonAt) {
        return jsonNoStore({ error: "Enter a valid date/time." }, 400);
      }
      updates.won_at = wonAt;
    }
    if (Object.keys(updates).length === 0) {
      return jsonNoStore({ error: "No changes were provided." }, 400);
    }

    const { data, error } = await supabase
      .from("recent_winners")
      .update(updates)
      .eq("id", body.winnerId)
      .select("id")
      .maybeSingle();
    if (error) return jsonNoStore({ error: error.message }, 500);
    if (!data) return jsonNoStore({ error: "Winner not found." }, 404);
    revalidatePath("/", "layout");
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("Could not update recent winner.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not update recent winner.",
      },
      500,
    );
  }
}
