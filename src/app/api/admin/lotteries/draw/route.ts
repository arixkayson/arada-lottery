import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { maskEthiopianPhone } from "@/lib/phone-auth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type {
  DatabaseId,
  LotteryRow,
} from "../../../../../../lib/database.types";

// Tickets count as accepted once their order is approved (mirrors the public
// participants page).
const ACCEPTED_TICKET_STATUSES = ["active", "approved", "confirmed"];
const PAGE_SIZE = 1000;

type DrawBody = {
  lotteryId?: unknown;
  mode?: unknown;
  manualTicketNumber?: unknown;
  videoUrl?: unknown;
};

type PatchBody = {
  lotteryId?: unknown;
  winnerVideoUrl?: unknown;
  prizeDelivered?: unknown;
};

type EligibleTicket = {
  id: DatabaseId;
  ticket_number: string;
  order_id: DatabaseId;
};

function isDatabaseId(value: unknown): value is DatabaseId {
  return (
    (typeof value === "string" && value.trim().length > 0) ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidVideoUrl(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || /^https?:\/\//i.test(trimmed);
}

function normalizeVideoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

async function readJson(request: Request) {
  try {
    const parsed: unknown = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // fall through
  }
  return null;
}

// Fetches EVERY accepted ticket for the lottery, paging past the PostgREST row
// cap so no eligible ticket can be excluded from the draw.
async function fetchEligibleTickets(lotteryId: DatabaseId) {
  const supabase = createSupabaseAdminClient();
  const tickets: EligibleTicket[] = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("tickets")
      .select("id, ticket_number, order_id")
      .eq("lottery_id", lotteryId)
      .in("status", ACCEPTED_TICKET_STATUSES)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);

    tickets.push(...((data ?? []) as EligibleTicket[]));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  return tickets;
}

function ticketMatches(ticketNumber: string, manualInput: string) {
  const input = manualInput.trim();
  if (!input) return false;
  if (ticketNumber === input) return true;
  if (/^\d+$/.test(input)) {
    const numeric = Number.parseInt(input, 10);
    if (Number.isSafeInteger(numeric) && String(numeric) === ticketNumber) {
      return true;
    }
  }
  return false;
}

export async function POST(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  const parsed = await readJson(request);
  if (!parsed) {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  const body = parsed as DrawBody;

  if (!isDatabaseId(body.lotteryId)) {
    return jsonNoStore({ error: "Invalid lottery id." }, 400);
  }
  if (body.mode !== "random" && body.mode !== "manual") {
    return jsonNoStore({ error: "Invalid draw mode." }, 400);
  }
  if (body.mode === "manual" && !isNonEmptyString(body.manualTicketNumber)) {
    return jsonNoStore(
      { error: "Enter the winning ticket number for a manual draw." },
      400,
    );
  }
  if (!isValidVideoUrl(body.videoUrl)) {
    return jsonNoStore(
      { error: "Enter a valid video link starting with http(s)://" },
      400,
    );
  }

  const lotteryId = body.lotteryId;
  const videoUrl = normalizeVideoUrl(body.videoUrl);

  try {
    const supabase = createSupabaseAdminClient();

    const { data: lottery, error: lotteryError } = await supabase
      .from("lotteries")
      .select(
        "id, status, winning_ticket, winner_ticket_number, drawn_at",
      )
      .eq("id", lotteryId)
      .maybeSingle();
    if (lotteryError) {
      return jsonNoStore({ error: lotteryError.message }, 500);
    }
    if (!lottery) {
      return jsonNoStore({ error: "Lottery not found." }, 404);
    }

    // A completed draw is locked forever: winners can never be overwritten.
    if (
      lottery.winner_ticket_number !== null ||
      lottery.winning_ticket !== null ||
      lottery.drawn_at !== null
    ) {
      return jsonNoStore(
        {
          error:
            "ይህ ዕጣ አስቀድሞ ተወግዷል። አሸናፊው ተቆልፏል እና እንደገና መውጣት አይቻልም። (This lottery has already been drawn. The winner is locked and cannot be redrawn.)",
        },
        409,
      );
    }

    const { count: pendingOrders, error: pendingError } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("lottery_id", lotteryId)
      .eq("status", "pending");
    if (pendingError) {
      return jsonNoStore({ error: pendingError.message }, 500);
    }
    if ((pendingOrders ?? 0) > 0) {
      return jsonNoStore(
        {
          error:
            "እባክዎ ለዚህ ዕጣ በመጠባበቅ ላይ ያሉ ሁሉንም ትዕዛዞች መጀመሪያ ያጸድቁ ወይም ያግዙ። (Please accept or reject all pending orders for this lottery before drawing.)",
        },
        409,
      );
    }

    const eligibleTickets = await fetchEligibleTickets(lotteryId);
    if (eligibleTickets.length === 0) {
      return jsonNoStore(
        {
          error:
            "ምንም የተረጋገጡ ቲኬቶች የሉም። (There are no accepted tickets to draw from.)",
        },
        400,
      );
    }

    let winningTicket: EligibleTicket;
    if (body.mode === "random") {
      winningTicket = eligibleTickets[randomInt(0, eligibleTickets.length)];
    } else {
      const manual = (body.manualTicketNumber as string).trim();
      const match = eligibleTickets.find((ticket) =>
        ticketMatches(ticket.ticket_number, manual),
      );
      if (!match) {
        return jsonNoStore(
          {
            error:
              "የተሰጠው ቲኬት ቁጥር በተረጋገጡት ቲኬቶች ውስጥ የለም። (The entered ticket number is not among the accepted tickets.)",
          },
          400,
        );
      }
      winningTicket = match;
    }

    let winnerOrderRef: string | null = null;
    let winnerPhoneMasked: string | null = null;
    if (winningTicket.order_id !== undefined && winningTicket.order_id !== null) {
      const { data: winnerOrder, error: orderError } = await supabase
        .from("orders")
        .select("order_ref, customer_phone")
        .eq("id", winningTicket.order_id)
        .maybeSingle();
      if (orderError) {
        return jsonNoStore({ error: orderError.message }, 500);
      }
      if (winnerOrder) {
        winnerOrderRef = winnerOrder.order_ref;
        winnerPhoneMasked = maskEthiopianPhone(
          winnerOrder.customer_phone ?? "",
        );
      }
    }

    const parsedWinnerNumber = Number.parseInt(winningTicket.ticket_number, 10);

    // Conditional update guards against a concurrent double-draw: the row only
    // updates while no winner has been recorded yet.
    const { data: updated, error: updateError } = await supabase
      .from("lotteries")
      .update({
        status: "completed",
        winning_ticket: winningTicket.ticket_number,
        winner_ticket_number: Number.isFinite(parsedWinnerNumber)
          ? parsedWinnerNumber
          : null,
        winner_order_ref: winnerOrderRef,
        winner_phone_masked: winnerPhoneMasked,
        winner_video_url: videoUrl,
        drawn_at: new Date().toISOString(),
        draw_method: body.mode,
      })
      .eq("id", lotteryId)
      .is("winner_ticket_number", null)
      .is("winning_ticket", null)
      .is("drawn_at", null)
      .select("id")
      .maybeSingle();

    if (updateError) {
      return jsonNoStore({ error: updateError.message }, 500);
    }
    if (!updated) {
      return jsonNoStore(
        {
          error:
            "ይህ ዕጣ አስቀድሞ ተወግዷል። አሸናፊው ተቆልፏል እና እንደገና መውጣት አይቻልም። (This lottery has already been drawn. The winner is locked and cannot be redrawn.)",
        },
        409,
      );
    }

    revalidatePath("/", "layout");
    return jsonNoStore({
      ok: true,
      winnerTicketNumber: winningTicket.ticket_number,
      winnerOrderRef,
      winnerPhoneMasked,
      drawMethod: body.mode,
      eligibleCount: eligibleTickets.length,
    });
  } catch (error) {
    console.error("Could not draw lottery.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error ? error.message : "Could not draw lottery.",
      },
      500,
    );
  }
}

// PATCH: post-draw winner management — update the proof/video URL and toggle
// prize delivery.
export async function PATCH(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  const parsed = await readJson(request);
  if (!parsed) {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  const body = parsed as PatchBody;

  if (!isDatabaseId(body.lotteryId)) {
    return jsonNoStore({ error: "Invalid lottery id." }, 400);
  }
  if (body.winnerVideoUrl !== undefined && !isValidVideoUrl(body.winnerVideoUrl)) {
    return jsonNoStore(
      { error: "Enter a valid video link starting with http(s)://" },
      400,
    );
  }
  if (
    body.prizeDelivered !== undefined &&
    typeof body.prizeDelivered !== "boolean"
  ) {
    return jsonNoStore({ error: "Invalid prize delivery flag." }, 400);
  }
  if (body.winnerVideoUrl === undefined && body.prizeDelivered === undefined) {
    return jsonNoStore({ error: "No changes were provided." }, 400);
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: lottery, error: lotteryError } = await supabase
      .from("lotteries")
      .select("id, winner_ticket_number, winning_ticket, drawn_at")
      .eq("id", body.lotteryId)
      .maybeSingle();
    if (lotteryError) {
      return jsonNoStore({ error: lotteryError.message }, 500);
    }
    if (!lottery) {
      return jsonNoStore({ error: "Lottery not found." }, 404);
    }
    const drawn =
      lottery.winner_ticket_number !== null ||
      lottery.winning_ticket !== null ||
      lottery.drawn_at !== null;
    if (!drawn) {
      return jsonNoStore(
        {
          error:
            "ይህ ዕጣ እስካሁን አልተወጣም። (This lottery has not been drawn yet.)",
        },
        400,
      );
    }

    const updates: Partial<LotteryRow> = {};
    if (body.winnerVideoUrl !== undefined) {
      updates.winner_video_url = normalizeVideoUrl(body.winnerVideoUrl);
    }
    if (body.prizeDelivered !== undefined) {
      updates.prize_delivered = body.prizeDelivered;
      updates.prize_delivered_at = body.prizeDelivered
        ? new Date().toISOString()
        : null;
    }

    const { data: updated, error: updateError } = await supabase
      .from("lotteries")
      .update(updates)
      .eq("id", body.lotteryId)
      .select("id, winner_video_url, prize_delivered, prize_delivered_at")
      .maybeSingle();
    if (updateError) {
      return jsonNoStore({ error: updateError.message }, 500);
    }
    if (!updated) {
      return jsonNoStore({ error: "Lottery not found." }, 404);
    }

    revalidatePath("/", "layout");
    return jsonNoStore({ ok: true, ...updated });
  } catch (error) {
    console.error("Could not update lottery winner details.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not update lottery winner details.",
      },
      500,
    );
  }
}
