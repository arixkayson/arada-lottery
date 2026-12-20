import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/adminAccess";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { DatabaseId } from "../../../../../lib/database.types";

type OrderActionBody = {
  action?: unknown;
  orderId?: unknown;
  rejectionReason?: unknown;
};

function isDatabaseId(value: unknown): value is DatabaseId {
  return (
    (typeof value === "string" && value.trim().length > 0) ||
    (typeof value === "number" && Number.isFinite(value))
  );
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
  const body = parsed as OrderActionBody;

  if (
    !isDatabaseId(body.orderId) ||
    (body.action !== "approve" && body.action !== "reject")
  ) {
    return jsonNoStore({ error: "Invalid order action." }, 400);
  }

  const orderStatus = body.action === "approve" ? "approved" : "rejected";
  const ticketStatus = body.action === "approve" ? "active" : "rejected";
  const rejectionReason =
    body.action === "reject"
      ? typeof body.rejectionReason === "string"
        ? body.rejectionReason.trim() || null
        : null
      : null;

  try {
    const supabase = createSupabaseAdminClient();
    if (body.action === "approve") {
      const { data: pendingOrder, error: pendingOrderError } = await supabase
        .from("orders")
        .select("lottery_id")
        .eq("id", body.orderId)
        .eq("status", "pending")
        .maybeSingle();

      if (pendingOrderError) {
        return jsonNoStore({ error: pendingOrderError.message }, 500);
      }
      if (!pendingOrder) {
        return jsonNoStore(
          { error: "The order was not found or is no longer pending." },
          409,
        );
      }

      const { data: lottery, error: lotteryError } = await supabase
        .from("lotteries")
        .select("status")
        .eq("id", pendingOrder.lottery_id)
        .maybeSingle();

      if (lotteryError) {
        return jsonNoStore({ error: lotteryError.message }, 500);
      }
      if (!lottery || !["open", "active"].includes(lottery.status.toLowerCase())) {
        return jsonNoStore(
          { error: "Orders cannot be approved after the lottery is closed." },
          409,
        );
      }
    }

    const { data: updatedOrder, error: orderError } = await supabase
      .from("orders")
      .update({ status: orderStatus, rejection_reason: rejectionReason })
      .eq("id", body.orderId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (orderError) {
      return jsonNoStore({ error: orderError.message }, 500);
    }
    if (!updatedOrder) {
      return jsonNoStore(
        { error: "The order was not found or is no longer pending." },
        409,
      );
    }

    const { data: updatedTickets, error: ticketError } = await supabase
      .from("tickets")
      .update({ status: ticketStatus })
      .eq("order_id", body.orderId)
      .eq("status", "pending")
      .select("id");

    if (ticketError || !updatedTickets?.length) {
      const rollback = await supabase
        .from("orders")
        .update({ status: "pending" })
        .eq("id", body.orderId)
        .eq("status", orderStatus)
        .select("id")
        .maybeSingle();
      const rollbackNote =
        rollback.error || !rollback.data
          ? " Order rollback also failed; reconcile this order and its tickets manually."
          : " The order was restored to pending.";

      return jsonNoStore(
        {
          error: `${
            ticketError?.message ?? "No pending tickets were updated."
          }${rollbackNote}`,
        },
        500,
      );
    }

    revalidatePath("/", "layout");
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("Could not update order status.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not update order status.",
      },
      500,
    );
  }
}
