import { requireAdminSession } from "@/lib/adminAccess";
import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

const PAGE_SIZE = 500;

export async function GET(request: Request) {
  const denied = requireAdminSession(request);
  if (denied) return denied;

  try {
    const supabase = createSupabaseAdminClient();
    const orders = [];
    const tickets = [];
    const lotteries = [];

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, order_ref, lottery_id, customer_name, customer_phone, payment_method, transaction_ref, receipt_url, total_amount, agent_code, status, rejection_reason, created_at",
        )
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load orders: ${error.message}`);
      orders.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, order_id, lottery_id, ticket_number, status")
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load tickets: ${error.message}`);
      tickets.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    const lotterySelect =
      "id, title, prize_title, second_prize, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, live_url, max_tickets_per_order, winner_ticket_number, winner_order_ref, winner_phone_masked, winner_video_url, drawn_at, draw_method, prize_delivered, prize_delivered_at, is_featured, is_archived, is_urgent, urgency_mode, created_at";
    const lotterySelectLegacy = lotterySelect.replace(
      ", urgency_mode",
      "",
    );
    let lotteryColumns = lotterySelect;

    for (let offset = 0; ; offset += PAGE_SIZE) {
      let { data, error } = await supabase
        .from("lotteries")
        .select(lotteryColumns)
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);
      // Graceful fallback before the urgency_mode migration is applied.
      if (error && lotteryColumns === lotterySelect) {
        lotteryColumns = lotterySelectLegacy;
        const retry = await supabase
          .from("lotteries")
          .select(lotteryColumns)
          .order("created_at", { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(`Could not load lotteries: ${error.message}`);
      lotteries.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    return jsonNoStore({ orders, tickets, lotteries });
  } catch (error) {
    console.error("Could not load admin dashboard data.", error);
    return jsonNoStore(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load admin dashboard data.",
      },
      500,
    );
  }
}
