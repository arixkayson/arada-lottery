import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { DatabaseId } from "../../../../../lib/database.types";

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
  status?: unknown;
  winningTicket?: unknown;
  featured?: unknown;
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

async function deleteLottery(lotteryId: DatabaseId) {
  const supabase = createSupabaseAdminClient();
  const [orders, tickets] = await Promise.all([
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("lottery_id", lotteryId),
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("lottery_id", lotteryId),
  ]);
  if (orders.error || tickets.error) {
    throw new Error(
      orders.error?.message ??
        tickets.error?.message ??
        "Could not check lottery references.",
    );
  }
  if ((orders.count ?? 0) > 0 || (tickets.count ?? 0) > 0) {
    return jsonNoStore(
      { error: "Lotteries with orders or tickets cannot be deleted." },
      409,
    );
  }

  const { data, error } = await supabase
    .from("lotteries")
    .delete()
    .eq("id", lotteryId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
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
          (typeof secondPrize !== "number" ||
            !Number.isFinite(secondPrize) ||
            secondPrize < 0))
      ) {
        return jsonNoStore({ error: "Enter valid lottery details." }, 400);
      }

      const drawDate = new Date(body.drawDate);
      if (Number.isNaN(drawDate.getTime())) {
        return jsonNoStore({ error: "Enter a valid draw date." }, 400);
      }

      const { error } = await supabase.from("lotteries").insert({
        title: body.title.trim(),
        prize_title: body.prizeTitle.trim(),
        second_prize: secondPrize,
        ticket_price: ticketPrice,
        total_tickets: totalTickets,
        prefix: isNonEmptyString(body.prefix) ? body.prefix.trim() : "",
        draw_date: body.drawDate,
        status: "open",
        winning_ticket: null,
        is_featured: false,
      });
      if (error) return jsonNoStore({ error: error.message }, 500);
      return jsonNoStore({ ok: true }, 201);
    }

    if (
      !isDatabaseId(body.lotteryId) ||
      (body.action !== "update" &&
        body.action !== "draw" &&
        body.action !== "feature")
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
      return jsonNoStore({ ok: true, is_featured: data.is_featured });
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
        .select("id")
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

      const { data, error } = await supabase
        .from("lotteries")
        .update({
          status: "drawn",
          winning_ticket: body.winningTicket.trim(),
        })
        .eq("id", body.lotteryId)
        .select("id")
        .maybeSingle();
      if (error) return jsonNoStore({ error: error.message }, 500);
      if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
      return jsonNoStore({ ok: true });
    }

    if (body.status !== "open" && body.status !== "closed") {
      return jsonNoStore({ error: "Invalid lottery status." }, 400);
    }
    const winningTicket = isNonEmptyString(body.winningTicket)
      ? body.winningTicket.trim()
      : null;
    const { data, error } = await supabase
      .from("lotteries")
      .update({
        status: body.status,
        winning_ticket: winningTicket,
      })
      .eq("id", body.lotteryId)
      .select("id")
      .maybeSingle();
    if (error) return jsonNoStore({ error: error.message }, 500);
    if (!data) return jsonNoStore({ error: "Lottery not found." }, 404);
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
