import { jsonNoStore } from "@/lib/api-response";
import { getEthiopianPhoneSearchValues } from "@/lib/phone-auth";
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
    orderRef?: unknown;
  };

  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const rawOrderRef =
    typeof body.orderRef === "string" ? body.orderRef.trim() : "";
  const orderRef = rawOrderRef.toUpperCase();

  if (!phone && !orderRef) {
    return jsonNoStore(
      { error: "Enter an Ethiopian mobile number or an order reference." },
      400,
    );
  }

  let phoneValues: string[] | null = null;
  if (orderRef) {
    if (!/^ARD-[A-Z0-9]{4,}$/.test(orderRef)) {
      return jsonNoStore(
        { error: "Enter a valid order reference (e.g. ARD-XXXXXX)." },
        400,
      );
    }
  } else {
    phoneValues = getEthiopianPhoneSearchValues(phone);
    if (!phoneValues) {
      return jsonNoStore(
        { error: "Enter a valid Ethiopian mobile number." },
        400,
      );
    }
  }

  try {
    const supabase = createSupabaseAdminClient();
    const baseQuery = supabase
      .from("orders")
      .select(
        "id, order_ref, lottery_id, customer_name, customer_phone, payment_method, total_amount, status, rejection_reason, created_at",
      );
    const filteredQuery = orderRef
      ? baseQuery.eq("order_ref", orderRef)
      : baseQuery.in("customer_phone", phoneValues ?? []);
    const { data: orders, error: ordersError } = await filteredQuery
      .order("created_at", { ascending: false })
      .limit(50);
    if (ordersError) {
      throw new Error(`Could not load customer orders: ${ordersError.message}`);
    }

    const customerOrders = (orders ?? []) as unknown as CustomerOrder[];
    if (customerOrders.length === 0) {
      return jsonNoStore({ orders: [] });
    }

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
            .select(
              "id, title, status, draw_date, winner_ticket_number, winner_phone_masked",
            )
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
        const orderPhone = order.customer_phone ?? "";
        const orderTickets = (ticketsByOrder.get(String(order.id)) ?? []).map(
          (ticket) => ({
            ...ticket,
            customer_phone: ticket.customer_phone || orderPhone,
          }),
        );
        return {
          ...order,
          customer_phone: orderPhone,
          lottery_title: lottery?.title ?? `Lottery ${order.lottery_id}`,
          lottery_status: lottery?.status ?? "unknown",
          draw_date: lottery?.draw_date ?? "",
          winner_ticket_number: lottery?.winner_ticket_number ?? null,
          winner_phone_masked: lottery?.winner_phone_masked ?? "",
          tickets: orderTickets,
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
