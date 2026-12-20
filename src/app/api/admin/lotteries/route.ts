import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { maskEthiopianPhone } from "@/lib/phone-auth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type {
  DatabaseId,
  LotteryRow,
} from "../../../../../lib/database.types";

type LotteryActionBody = {
  action?: unknown;
  lotteryId?: unknown;
  title?: unknown;
  prizeTitle?: unknown;
  secondPrize?: unknown;
  ticketPrice?: unknown;
  totalTickets?: unknown;
  prefix?: unknown;
  drawDate?: unknown;
  drawTime?: unknown;
  liveUrl?: unknown;
  maxTicketsPerOrder?: unknown;
  status?: unknown;
  winningTicket?: unknown;
  winnerVideoUrl?: unknown;
  featured?: unknown;
  isUrgent?: unknown;
  urgencyMode?: unknown;
  isFeatured?: unknown;
  isArchived?: unknown;
};

const URGENCY_MODES = ["auto", "urgent", "normal"] as const;
type UrgencyMode = (typeof URGENCY_MODES)[number];

function isUrgencyMode(value: unknown): value is UrgencyMode {
  return (
    typeof value === "string" &&
    (URGENCY_MODES as readonly string[]).includes(value)
  );
}

function urgencyModeToFlags(mode: UrgencyMode) {
  return { urgency_mode: mode, is_urgent: mode === "urgent" };
}

const LOTTERY_STATUSES = [
  "draft",
  "open",
  "paused",
  "sold_out",
  "completed",
] as const;
type LotteryStatus = (typeof LOTTERY_STATUSES)[number];

function isDatabaseId(value: unknown): value is DatabaseId {
  return (
    (typeof value === "string" && value.trim().length > 0) ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isLotteryStatus(value: unknown): value is LotteryStatus {
  return (
    typeof value === "string" &&
    (LOTTERY_STATUSES as readonly string[]).includes(value)
  );
}

function isValidMaxTickets(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "number" && Number.isInteger(value) && value > 0)
  );
}

function normalizeMaxTickets(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function isValidLiveUrl(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || /^https?:\/\//i.test(trimmed);
}

function normalizeLiveUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function isValidDrawTime(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || /^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed);
}

function normalizeDrawTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

async function deleteLottery(lotteryId: DatabaseId) {
  const supabase = createSupabaseAdminClient();

  // Hard delete: remove child rows first so FK constraints never throw.
  // Tickets reference both lotteries and orders; orders reference lotteries.
  const { error: ticketsError } = await supabase
    .from("tickets")
    .delete()
    .eq("lottery_id", lotteryId);
  if (ticketsError) throw new Error(ticketsError.message);

  const { error: ordersError } = await supabase
    .from("orders")
    .delete()
    .eq("lottery_id", lotteryId);
  if (ordersError) throw new Error(ordersError.message);

  const { data, error } = await supabase
    .from("lotteries")
    .delete()
    .eq("id", lotteryId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
  revalidatePath("/", "layout");
  return jsonNoStore({ ok: true });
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
  const body = parsed as LotteryActionBody;

  try {
    const supabase = createSupabaseAdminClient();

    if (body.action === "create") {
      const ticketPrice = body.ticketPrice;
      const totalTickets = body.totalTickets;
      const secondPrize = body.secondPrize;
      if (
        !isNonEmptyString(body.title) ||
        !isNonEmptyString(body.prizeTitle) ||
        !isNonEmptyString(body.drawDate) ||
        !Number.isFinite(ticketPrice) ||
        typeof ticketPrice !== "number" ||
        ticketPrice <= 0 ||
        !Number.isInteger(totalTickets) ||
        typeof totalTickets !== "number" ||
        totalTickets <= 0 ||
        (secondPrize !== null &&
          secondPrize !== undefined &&
          (typeof secondPrize !== "number" ||
            !Number.isFinite(secondPrize) ||
            secondPrize < 0)) ||
        !isValidMaxTickets(body.maxTicketsPerOrder) ||
        !isValidLiveUrl(body.liveUrl) ||
        !isValidDrawTime(body.drawTime) ||
        (body.status !== undefined && !isLotteryStatus(body.status)) ||
        (body.urgencyMode !== undefined && !isUrgencyMode(body.urgencyMode))
      ) {
        return jsonNoStore({ error: "Enter valid lottery details." }, 400);
      }

      const drawDate = new Date(body.drawDate);
      if (Number.isNaN(drawDate.getTime())) {
        return jsonNoStore({ error: "Enter a valid draw date." }, 400);
      }

      if (body.isFeatured === true) {
        // Only one round can be featured at a time.
        const { error: clearError } = await supabase
          .from("lotteries")
          .update({ is_featured: false })
          .eq("is_featured", true);
        if (clearError) return jsonNoStore({ error: clearError.message }, 500);
      }

      const { error } = await supabase.from("lotteries").insert({
        title: body.title.trim(),
        prize_title: body.prizeTitle.trim(),
        second_prize: typeof secondPrize === "number" ? secondPrize : null,
        ticket_price: ticketPrice,
        total_tickets: totalTickets,
        prefix: isNonEmptyString(body.prefix) ? body.prefix.trim() : "",
        draw_date: body.drawDate,
        draw_time: normalizeDrawTime(body.drawTime),
        live_url: normalizeLiveUrl(body.liveUrl),
        max_tickets_per_order: normalizeMaxTickets(body.maxTicketsPerOrder),
        status: isLotteryStatus(body.status) ? body.status : "open",
        winning_ticket: null,
        is_featured: body.isFeatured === true,
        ...urgencyModeToFlags(
          isUrgencyMode(body.urgencyMode) ? body.urgencyMode : "auto",
        ),
        is_archived: false,
      });
      if (error) return jsonNoStore({ error: error.message }, 500);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true }, 201);
    }

    if (
      !isDatabaseId(body.lotteryId) ||
      (body.action !== "update" &&
        body.action !== "draw" &&
        body.action !== "feature" &&
        body.action !== "archive")
    ) {
      return jsonNoStore({ error: "Invalid lottery action." }, 400);
    }

    if (body.action === "feature") {
      if (typeof body.featured !== "boolean") {
        return jsonNoStore({ error: "Invalid feature flag." }, 400);
      }

      if (body.featured) {
        const { error: clearError } = await supabase
          .from("lotteries")
          .update({ is_featured: false })
          .neq("id", body.lotteryId);
        if (clearError) return jsonNoStore({ error: clearError.message }, 500);
      }

      const { data, error } = await supabase
        .from("lotteries")
        .update({ is_featured: body.featured })
        .eq("id", body.lotteryId)
        .select("id, is_featured")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true, is_featured: data.is_featured });
    }

    if (body.action === "archive") {
      if (typeof body.isArchived !== "boolean") {
        return jsonNoStore({ error: "Invalid archive flag." }, 400);
      }
      const { data, error } = await supabase
        .from("lotteries")
        .update({ is_archived: body.isArchived })
        .eq("id", body.lotteryId)
        .select("id, is_archived")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true, is_archived: data.is_archived });
    }

    if (body.action === "draw") {
      if (!isNonEmptyString(body.winningTicket)) {
        return jsonNoStore(
          { error: "Enter the winning ticket before drawing." },
          400,
        );
      }
      const { data: winningTicket, error: ticketError } = await supabase
        .from("tickets")
        .select("id, ticket_number, order_id")
        .eq("lottery_id", body.lotteryId)
        .eq("ticket_number", body.winningTicket.trim())
        .eq("status", "active")
        .maybeSingle();
      if (ticketError) {
        return jsonNoStore({ error: ticketError.message }, 500);
      }
      if (!winningTicket) {
        return jsonNoStore(
          {
            error:
              "The winning ticket must be an active ticket in this lottery.",
          },
          400,
        );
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

      const parsedWinnerNumber = Number.parseInt(body.winningTicket.trim(), 10);

      const { data, error } = await supabase
        .from("lotteries")
        .update({
          status: "completed",
          winning_ticket: body.winningTicket.trim(),
          winner_ticket_number: Number.isFinite(parsedWinnerNumber)
            ? parsedWinnerNumber
            : null,
          winner_order_ref: winnerOrderRef,
          winner_phone_masked: winnerPhoneMasked,
          drawn_at: new Date().toISOString(),
        })
        .eq("id", body.lotteryId)
        .select("id")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
      revalidatePath("/", "layout");
      return jsonNoStore({ ok: true });
    }

    // action === "update": full editable lottery details.
    const { count: soldCount, error: countError } = await supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("lottery_id", body.lotteryId)
      .in("status", ["pending", "active"]);
    if (countError) return jsonNoStore({ error: countError.message }, 500);
    const committedTickets = soldCount ?? 0;

    const updates: Partial<LotteryRow> = {};

    if (body.title !== undefined) {
      if (!isNonEmptyString(body.title)) {
        return jsonNoStore({ error: "Enter a valid lottery title." }, 400);
      }
      updates.title = body.title.trim();
    }

    if (body.prizeTitle !== undefined) {
      if (!isNonEmptyString(body.prizeTitle)) {
        return jsonNoStore({ error: "Enter a valid prize title." }, 400);
      }
      updates.prize_title = body.prizeTitle.trim();
    }

    if (body.secondPrize !== undefined) {
      if (body.secondPrize === null) {
        updates.second_prize = null;
      } else if (
        typeof body.secondPrize !== "number" ||
        !Number.isFinite(body.secondPrize) ||
        body.secondPrize < 0
      ) {
        return jsonNoStore({ error: "Enter a valid second prize." }, 400);
      } else {
        updates.second_prize = body.secondPrize;
      }
    }

    if (body.ticketPrice !== undefined) {
      if (
        typeof body.ticketPrice !== "number" ||
        !Number.isFinite(body.ticketPrice) ||
        body.ticketPrice <= 0
      ) {
        return jsonNoStore({ error: "Enter a valid ticket price." }, 400);
      }
      updates.ticket_price = body.ticketPrice;
    }

    if (body.totalTickets !== undefined) {
      if (
        typeof body.totalTickets !== "number" ||
        !Number.isInteger(body.totalTickets) ||
        body.totalTickets <= 0
      ) {
        return jsonNoStore({ error: "Enter a valid ticket total." }, 400);
      }
      if (body.totalTickets < committedTickets) {
        return jsonNoStore(
          {
            error: `The total cannot be lower than the ${committedTickets} tickets already sold or pending.`,
          },
          400,
        );
      }
      updates.total_tickets = body.totalTickets;
    }

    if (body.prefix !== undefined) {
      if (typeof body.prefix !== "string") {
        return jsonNoStore({ error: "Enter a valid prefix." }, 400);
      }
      updates.prefix = body.prefix.trim();
    }

    if (body.drawDate !== undefined) {
      if (
        !isNonEmptyString(body.drawDate) ||
        Number.isNaN(new Date(body.drawDate).getTime())
      ) {
        return jsonNoStore({ error: "Enter a valid draw date." }, 400);
      }
      updates.draw_date = body.drawDate;
    }

    if (body.drawTime !== undefined) {
      if (!isValidDrawTime(body.drawTime)) {
        return jsonNoStore({ error: "Enter a valid draw time." }, 400);
      }
      updates.draw_time = normalizeDrawTime(body.drawTime);
    }

    if (body.liveUrl !== undefined) {
      if (!isValidLiveUrl(body.liveUrl)) {
        return jsonNoStore(
          { error: "Enter a valid live link starting with http(s)://" },
          400,
        );
      }
      updates.live_url = normalizeLiveUrl(body.liveUrl);
    }

    if (body.maxTicketsPerOrder !== undefined) {
      if (!isValidMaxTickets(body.maxTicketsPerOrder)) {
        return jsonNoStore(
          { error: "Enter a valid per-order ticket limit." },
          400,
        );
      }
      updates.max_tickets_per_order = normalizeMaxTickets(
        body.maxTicketsPerOrder,
      );
    }

    if (body.status !== undefined) {
      if (!isLotteryStatus(body.status)) {
        return jsonNoStore({ error: "Invalid lottery status." }, 400);
      }
      updates.status = body.status;
    }

    if (body.winningTicket !== undefined) {
      updates.winning_ticket = isNonEmptyString(body.winningTicket)
        ? body.winningTicket.trim()
        : null;
    }

    if (body.winnerVideoUrl !== undefined) {
      if (!isValidLiveUrl(body.winnerVideoUrl)) {
        return jsonNoStore(
          { error: "Enter a valid winner video link starting with http(s)://" },
          400,
        );
      }
      updates.winner_video_url = normalizeLiveUrl(body.winnerVideoUrl);
    }

    if (body.urgencyMode !== undefined || body.isUrgent !== undefined) {
      const mode: UrgencyMode = isUrgencyMode(body.urgencyMode)
        ? body.urgencyMode
        : body.isUrgent === true
          ? "urgent"
          : body.isUrgent === false
            ? "auto"
            : "auto";
      if (body.urgencyMode !== undefined && !isUrgencyMode(body.urgencyMode)) {
        return jsonNoStore({ error: "Invalid urgency mode." }, 400);
      }
      if (body.isUrgent !== undefined && typeof body.isUrgent !== "boolean") {
        return jsonNoStore({ error: "Invalid urgent flag." }, 400);
      }
      Object.assign(updates, urgencyModeToFlags(mode));
    }

    if (body.isFeatured !== undefined) {
      if (typeof body.isFeatured !== "boolean") {
        return jsonNoStore({ error: "Invalid feature flag." }, 400);
      }
      if (body.isFeatured) {
        const { error: clearError } = await supabase
          .from("lotteries")
          .update({ is_featured: false })
          .neq("id", body.lotteryId);
        if (clearError) return jsonNoStore({ error: clearError.message }, 500);
      }
      updates.is_featured = body.isFeatured;
    }

    if (Object.keys(updates).length === 0) {
      return jsonNoStore({ error: "No changes were provided." }, 400);
    }

    const { data, error } = await supabase
      .from("lotteries")
      .update(updates)
      .eq("id", body.lotteryId)
      .select("id")
      .maybeSingle();
    if (error) return jsonNoStore({ error: error.message }, 500);
    if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
    revalidatePath("/", "layout");
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("Could not update lottery.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error ? error.message : "Could not update lottery.",
      },
      500,
    );
  }
}

export async function DELETE(request: Request) {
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
  const body = parsed as { lotteryId?: unknown };
  if (!isDatabaseId(body.lotteryId)) {
    return jsonNoStore({ error: "Invalid lottery id." }, 400);
  }

  try {
    return await deleteLottery(body.lotteryId);
  } catch (error) {
    console.error("Could not delete lottery.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error ? error.message : "Could not delete lottery.",
      },
      500,
    );
  }
}
