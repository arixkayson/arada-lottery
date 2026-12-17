import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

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
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_ref, lottery_id, customer_name, customer_phone, payment_method, total_amount, status, created_at",
      )
      .in("customer_phone", phoneValues)
      .ilike("order_ref", orderRef)
      .maybeSingle();
    if (orderError) {
      throw new Error(`Could not load customer order: ${orderError.message}`);
    }
    if (!order) return jsonNoStore({ orders: [] });

    const ticketRows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, order_id, lottery_id, ticket_number, customer_phone, status",
        )
        .eq("order_id", order.id)
        .neq("status", "rejected")
        .range(offset, offset + 499);
      if (error) {
        throw new Error(`Could not load customer tickets: ${error.message}`);
      }
      ticketRows.push(...(data ?? []));
      if ((data ?? []).length < 500) break;
    }

    const { data: lottery, error: lotteryError } = await supabase
      .from("lotteries")
      .select("id, title, status, draw_date")
      .eq("id", order.lottery_id)
      .maybeSingle();
    if (lotteryError) {
      throw new Error(`Could not load lottery details: ${lotteryError.message}`);
    }

    return jsonNoStore({
      orders: [
        {
          ...order,
          lottery_title: lottery?.title ?? `Lottery ${order.lottery_id}`,
          lottery_status: lottery?.status ?? "unknown",
          draw_date: lottery?.draw_date ?? "",
          tickets: ticketRows,
        },
      ],
    });
  } catch (error) {
    console.error("Could not complete customer ticket lookup.", error);
    return jsonNoStore(
      { error: "Could not load tickets. Please try again." },
      500,
    );
  }
}
