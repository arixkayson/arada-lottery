import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDrawDate } from "@/lib/lottery-display";
import { maskEthiopianPhone } from "@/lib/phone-auth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

// Tickets count as "verified participants" once an admin approves the order.
const ACCEPTED_TICKET_STATUSES = ["active", "approved", "confirmed"];
const PAGE_SIZE = 100;

type ParticipantsSearchParams = {
  q?: string;
  page?: string;
};

function toDatabaseId(id: string) {
  return /^\d+$/.test(id) ? Number(id) : id;
}

function buildHref(basePath: string, q: string, page: number) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export default function ParticipantsPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParticipantsSearchParams>;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <Suspense fallback={<ParticipantsSkeleton />}>
        <ParticipantsContent
          params={props.params}
          searchParams={props.searchParams}
        />
      </Suspense>
    </main>
  );
}

function ParticipantsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="h-28 animate-pulse rounded-3xl bg-white ring-1 ring-[#064E3B]/10" />
      <div className="h-12 animate-pulse rounded-2xl bg-white ring-1 ring-[#064E3B]/10" />
      <div className="h-64 animate-pulse rounded-3xl bg-white ring-1 ring-[#064E3B]/10" />
    </div>
  );
}

async function ParticipantsContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParticipantsSearchParams>;
}) {
  const { id } = await params;
  const { q: rawQuery, page: rawPage } = await searchParams;
  const lotteryId = toDatabaseId(id);
  const query = (rawQuery ?? "").trim();
  const page = Math.max(1, Number.parseInt(rawPage ?? "1", 10) || 1);
  const basePath = `/lotteries/${id}/participants`;
  const supabase = createSupabaseAdminClient();

  const { data: lottery, error: lotteryError } = await supabase
    .from("lotteries")
    .select("id, title, prize_title, status, draw_date, draw_time, is_archived")
    .eq("id", lotteryId)
    .maybeSingle();

  if (lotteryError || !lottery || lottery.is_archived) {
    notFound();
  }

  const isOrderRefSearch = /^ard-/i.test(query);
  const isTicketSearch = query.length > 0 && !isOrderRefSearch;

  let orderIdFilter: string[] | null = null;
  if (isOrderRefSearch) {
    const { data: matchedOrders, error: ordersError } = await supabase
      .from("orders")
      .select("id")
      .ilike("order_ref", `%${query.toUpperCase()}%`)
      .limit(500);
    if (ordersError) {
      throw new Error(`Could not load orders: ${ordersError.message}`);
    }
    orderIdFilter = (matchedOrders ?? []).map((order) => String(order.id));
  }

  const emptyResult = isOrderRefSearch && orderIdFilter?.length === 0;

  const ticketsQuery = supabase
    .from("tickets")
    .select("id, ticket_number, order_id", { count: "exact" })
    .eq("lottery_id", lotteryId)
    .in("status", ACCEPTED_TICKET_STATUSES);

  const filteredTickets = orderIdFilter
    ? ticketsQuery.in("order_id", orderIdFilter)
    : isTicketSearch
      ? ticketsQuery.ilike("ticket_number", `%${query}%`)
      : ticketsQuery;

  const from = (page - 1) * PAGE_SIZE;
  const { data: ticketData, count, error: ticketsError } = emptyResult
    ? { data: [] as { id: string | number; ticket_number: string; order_id: string | number }[], count: 0, error: null }
    : await filteredTickets
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

  if (ticketsError) {
    throw new Error(`Could not load participants: ${ticketsError.message}`);
  }

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const orderIds = Array.from(
    new Set((ticketData ?? []).map((ticket) => String(ticket.order_id))),
  );
  const { data: orderData, error: orderDataError } = orderIds.length
    ? await supabase
        .from("orders")
        .select("id, order_ref, customer_phone")
        .in("id", orderIds)
    : { data: [] as { id: string | number; order_ref: string; customer_phone: string | null }[], error: null };

  if (orderDataError) {
    throw new Error(`Could not load participant orders: ${orderDataError.message}`);
  }

  const ordersById = new Map(
    (orderData ?? []).map((order) => [String(order.id), order]),
  );

  const participants = (ticketData ?? []).map((ticket) => {
    const order = ordersById.get(String(ticket.order_id));
    return {
      id: String(ticket.id),
      ticketNumber: ticket.ticket_number,
      orderRef: order?.order_ref ?? "—",
      phoneMasked: maskEthiopianPhone(order?.customer_phone ?? ""),
    };
  });

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-[#064E3B] p-4 text-white shadow-lg shadow-[#064E3B]/15 sm:p-5">
        <Link
          href={`/lotteries/${id}`}
          prefetch={false}
          className="text-xs font-bold text-[#A7F3D0] transition hover:text-white"
        >
          ← ወደ ዕጣው ተመለስ (Back to lottery)
        </Link>
        <h1 className="mt-2 text-lg font-extrabold tracking-tight sm:text-xl">
          የተሳታፊዎች ዝርዝር (Participants)
        </h1>
        <p className="mt-0.5 truncate text-sm font-semibold text-[#D1FAE5]">
          {lottery.title}
        </p>
        <p className="mt-1 text-xs text-[#A7F3D0]">
          የተረጋገጡ ቲኬቶች ብቻ · {total.toLocaleString()} ጠቅላላ
          {lottery.draw_date
            ? ` · ዕጣ የሚወጣው ${formatDrawDate(lottery.draw_date, lottery.draw_time)}`
            : ""}
        </p>
      </section>

      <form method="get" action={basePath} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="participants-search">
          Search by ticket number or order reference
        </label>
        <input
          id="participants-search"
          type="search"
          name="q"
          defaultValue={query}
          placeholder="ቲኬት ቁጥር ወይም ARD-XXXXXX"
          autoComplete="off"
          className="min-h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-white px-3.5 text-sm font-medium text-[#111827] uppercase outline-none transition placeholder:normal-case placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:ring-2 focus:ring-[#0B6B46]/15"
        />
        <button
          type="submit"
          className="min-h-12 shrink-0 rounded-2xl bg-[#0B6B46] px-7 py-3 text-sm font-bold text-white transition hover:bg-[#064E3B]"
        >
          ፈልግ (Search)
        </button>
      </form>

      {participants.length === 0 ? (
        <p className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
          {query
            ? "ከፍለጋው ጋር የሚዛመድ ተሳታፊ አልተገኘም። (No matching participants.)"
            : "እስካሁን የተረጋገጠ ተሳታፊ የለም። (No verified participants yet.)"}
        </p>
      ) : (
        <section className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#064E3B]/10">
          <table className="w-full table-auto text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#064E3B]/10 text-[#6B7280]">
                <th scope="col" className="px-3 py-3 font-semibold">
                  ቲኬት ቁጥር
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">
                  የትዕዛዝ መለያ
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">
                  ስልክ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#064E3B]/10">
              {participants.map((participant) => (
                <tr key={participant.id}>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center rounded-full bg-[#FACC15] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#064E3B]">
                      {participant.ticketNumber}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold text-[#111827]">
                    {participant.orderRef}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-[#6B7280]">
                    {participant.phoneMasked}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="Participants pagination"
          className="flex items-center justify-between gap-3"
        >
          {safePage > 1 ? (
            <Link
              href={buildHref(basePath, query, safePage - 1)}
              prefetch={false}
              className="inline-flex min-h-10 items-center rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white"
            >
              ← ቀዳሚ
            </Link>
          ) : (
            <span className="inline-flex min-h-10 items-center rounded-xl border border-[#064E3B]/10 bg-white/60 px-4 text-sm font-bold text-[#6B7280]/60">
              ← ቀዳሚ
            </span>
          )}
          <span className="text-xs font-semibold text-[#6B7280]">
            ገጽ {safePage} / {totalPages}
          </span>
          {safePage < totalPages ? (
            <Link
              href={buildHref(basePath, query, safePage + 1)}
              prefetch={false}
              className="inline-flex min-h-10 items-center rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white"
            >
              ቀጣይ →
            </Link>
          ) : (
            <span className="inline-flex min-h-10 items-center rounded-xl border border-[#064E3B]/10 bg-white/60 px-4 text-sm font-bold text-[#6B7280]/60">
              ቀጣይ →
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
