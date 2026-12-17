import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

type CustomerOrder = {
  id: number | string;
  order_ref: string;
  lottery_id: number | string;
  customer_name: string;
  customer_phone: string;
  payment_method: string;
  total_amount: number;
  status: string;
  rejection_reason: string | null;
  created_at: string;
};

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
  const body = parsed as {
    phone?: unknown;
    order_ref?: unknown;
  };

  if (
    typeof body.phone !== "string" ||
    typeof body.order_ref !== "string" ||
    !body.order_ref.trim() ||
    body.order_ref.trim().length > 120 ||
    !/^[a-z0-9-]+$/i.test(body.order_ref.trim())
  ) {
    return jsonNoStore(
      { error: "Enter a valid phone number and order reference." },
      400,
    );
  }
  const phoneValues = getPhoneSearchValues(body.phone);
  if (!phoneValues) {
    return jsonNoStore({ error: "Enter a valid Ethiopian mobile number." }, 400);
  }
  const orderRef = body.order_ref.trim();

  try {
    const supabase = createSupabaseAdminClient();
    const { data: matchedOrder, error: matchedOrderError } = await supabase
      .from("orders")
      .select("id")
      .in("customer_phone", phoneValues)
      .ilike("order_ref", orderRef)
      .maybeSingle();
    if (matchedOrderError) {
      throw new Error(
        `Could not verify customer order: ${matchedOrderError.message}`,
      );
    }
    if (!matchedOrder) return jsonNoStore({ orders: [] });

    const { data: orders, error: ordersError } = await supabase
      .from("orders")
      .select(
        "id, order_ref, lottery_id, customer_name, customer_phone, payment_method, total_amount, status, rejection_reason, created_at",
      )
      .in("customer_phone", phoneValues)
      .order("created_at", { ascending: false })
      .limit(50);
    if (ordersError) {
      throw new Error(`Could not load customer orders: ${ordersError.message}`);
    }

    const customerOrders = (orders ?? []) as unknown as CustomerOrder[];
    const orderIds = customerOrders.map((order) => order.id);
    const lotteryIds = Array.from(
      new Set(customerOrders.map((order) => order.lottery_id)),
    );
    const ticketsByOrder = new Map<string, typeof ticketRows>();
    let ticketRows: {
      id: number | string;
      order_id: number | string;
      lottery_id: number | string;
      ticket_number: string;
      customer_phone: string;
      status: string;
    }[] = [];

    if (orderIds.length > 0) {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, order_id, lottery_id, ticket_number, customer_phone, status",
        )
        .in("order_id", orderIds);
      if (error) {
        throw new Error(`Could not load customer tickets: ${error.message}`);
      }
      ticketRows = data ?? [];
    }

    for (const ticket of ticketRows) {
      const orderKey = String(ticket.order_id);
      const orderTickets = ticketsByOrder.get(orderKey) ?? [];
      orderTickets.push(ticket);
      ticketsByOrder.set(orderKey, orderTickets);
    }

    const { data: lotteries, error: lotteriesError } =
      lotteryIds.length > 0
        ? await supabase
            .from("lotteries")
            .select("id, title, status, draw_date")
            .in("id", lotteryIds)
        : { data: [], error: null };
    if (lotteriesError) {
      throw new Error(
        `Could not load lottery details: ${lotteriesError.message}`,
      );
    }
    const lotteriesById = new Map(
      (lotteries ?? []).map((lottery) => [String(lottery.id), lottery]),
    );

    return jsonNoStore({
      orders: customerOrders.map((order) => {
        const lottery = lotteriesById.get(String(order.lottery_id));
        return {
          ...order,
          lottery_title: lottery?.title ?? `Lottery ${order.lottery_id}`,
          lottery_status: lottery?.status ?? "unknown",
          draw_date: lottery?.draw_date ?? "",
          tickets: ticketsByOrder.get(String(order.id)) ?? [],
        };
      }),
    });
  } catch (error) {
    console.error("Could not complete customer ticket lookup.", error);
    return jsonNoStore(
      { error: "Could not load tickets. Please try again." },
      500,
    );
  }
}
