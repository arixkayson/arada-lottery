import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

const PAGE_SIZE = 500;

function getPhoneSearchValues(phone: string) {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  let normalized =
    digits.startsWith("251") && digits.length === 12
      ? `0${digits.slice(3)}`
      : digits;
  if (digits.length === 9 && /^[79]/.test(digits)) {
    normalized = `0${digits}`;
  }

  if (!/^0[79]\d{8}$/.test(normalized)) return null;

  const values = [
    trimmed,
    digits,
    normalized,
    `+251${normalized.slice(1)}`,
    `251${normalized.slice(1)}`,
  ];
  return Array.from(new Set(values.filter(Boolean)));
}

export async function POST(request: Request) {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  const body = parsed as { phone?: unknown };

  if (typeof body.phone !== "string") {
    return jsonNoStore({ error: "Enter a valid phone number." }, 400);
  }
  const phoneValues = getPhoneSearchValues(body.phone);
  if (!phoneValues) {
    return jsonNoStore({ error: "Enter a valid Ethiopian mobile number." }, 400);
  }

  try {
    const supabase = createSupabaseAdminClient();
    const orderRows = [];
    const ticketRows = [];

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id, order_ref, lottery_id, customer_name, customer_phone, payment_method, total_amount, status, created_at",
        )
        .in("customer_phone", phoneValues)
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load customer orders: ${error.message}`);
      orderRows.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, order_id, lottery_id, ticket_number, customer_phone, status",
        )
        .in("customer_phone", phoneValues)
        .neq("status", "rejected")
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load customer tickets: ${error.message}`);
      ticketRows.push(...(data ?? []));
      if ((data ?? []).length < PAGE_SIZE) break;
    }

    const lotteryIds = Array.from(
      new Map(
        orderRows.map((order) => [String(order.lottery_id), order.lottery_id]),
      ).values(),
    );
    const lotteryRows = [];
    for (let offset = 0; offset < lotteryIds.length; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("lotteries")
        .select("id, title, status, draw_date")
        .in("id", lotteryIds.slice(offset, offset + PAGE_SIZE));
      if (error) throw new Error(`Could not load lottery details: ${error.message}`);
      lotteryRows.push(...(data ?? []));
    }

    const lotteryById = new Map(
      lotteryRows.map((lottery) => [String(lottery.id), lottery]),
    );
    const ticketsByOrder = new Map<string, typeof ticketRows>();
    for (const ticket of ticketRows) {
      const orderKey = String(ticket.order_id);
      const group = ticketsByOrder.get(orderKey) ?? [];
      group.push(ticket);
      ticketsByOrder.set(orderKey, group);
    }

    const orders = orderRows.flatMap((order) => {
      const tickets = ticketsByOrder.get(String(order.id)) ?? [];
      if (tickets.length === 0) return [];
      const lottery = lotteryById.get(String(order.lottery_id));
      return [
        {
          ...order,
          lottery_title: lottery?.title ?? `Lottery ${order.lottery_id}`,
          lottery_status: lottery?.status ?? "unknown",
          draw_date: lottery?.draw_date ?? "",
          tickets,
        },
      ];
    });

    return jsonNoStore({ orders });
  } catch (error) {
    console.error("Could not complete customer ticket lookup.", error);
    return jsonNoStore(
      { error: "Could not load tickets. Please try again." },
      500,
    );
  }
}
