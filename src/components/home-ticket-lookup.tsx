"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import TrophyIcon from "@/components/trophy-icon";
import { siteConfig } from "@/config/site";

type LookupTicket = {
  id: number | string;
  ticket_number: string;
  status: string;
};

type LookupOrder = {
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
  lottery_title: string;
  lottery_status: string;
  draw_date: string;
  winner_ticket_number: number | null;
  tickets: LookupTicket[];
};

type LookupResult =
  | { kind: "success"; orders: LookupOrder[] }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | null;

function statusLabel(status: string) {
  const value = status.toLowerCase();
  if (value === "rejected") return "Rejected";
  if (value === "pending") return "Pending";
  if (["approved", "active", "confirmed"].includes(value)) return "Accepted";
  return status;
}

function statusTone(status: string) {
  const value = status.toLowerCase();
  if (value === "rejected") {
    return "bg-[#DC2626] text-white";
  }
  if (value === "pending") {
    return "bg-[#FEF9C3] text-[#854D0E]";
  }
  return "bg-[#D1FAE5] text-[#064E3B]";
}

function isCompletedLottery(status: string) {
  return status.toLowerCase() === "completed";
}

function orderHasWinningTicket(order: LookupOrder) {
  if (order.winner_ticket_number === null || order.winner_ticket_number === undefined) {
    return false;
  }
  const winner = String(order.winner_ticket_number);
  return order.tickets.some(
    (ticket) => String(ticket.ticket_number) === winner,
  );
}

export default function HomeTicketLookup() {
  const [value, setValue] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<LookupResult>(null);

  async function checkTickets(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;

    setChecking(true);
    setResult(null);
    const looksLikeReference = /[a-z]/i.test(trimmed);
    try {
      const response = await fetch("/api/tickets/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(
          looksLikeReference ? { orderRef: trimmed } : { phone: trimmed },
        ),
      });
      const data = (await response.json()) as {
        orders?: LookupOrder[];
        error?: string;
      };
      if (!response.ok) {
        setResult({
          kind: "error",
          message: data.error ?? "Could not load tickets. Please try again.",
        });
        return;
      }
      const orders = Array.isArray(data.orders) ? data.orders : [];
      if (orders.length === 0) {
        setResult({ kind: "not-found" });
        return;
      }
      setResult({ kind: "success", orders });
    } catch {
      setResult({
        kind: "error",
        message: "Could not connect to the ticket service. Please try again.",
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <section
      aria-labelledby="check-ticket-heading"
      className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-7"
    >
      <div className="mb-5">
        <h2
          id="check-ticket-heading"
          className="text-lg font-extrabold text-[#111827] sm:text-xl"
        >
          ቲኬትዎን ያረጋግጡ (Check Your Ticket)
        </h2>
        <p className="mt-1 text-sm text-[#6B7280]">
          ስልክ ቁጥርዎን ወይም የትዕዛዝ መለያዎን (ARD-XXXXXX) በማስገባት የቲኬትዎን ሁኔታ ይመልከቱ።
        </p>
      </div>

      <form onSubmit={checkTickets} className="flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="home-ticket-lookup-input">
          Phone number or order reference
        </label>
        <input
          id="home-ticket-lookup-input"
          type="text"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setResult(null);
          }}
          placeholder="ስልክ ቁጥር ወይም ARD-... (0911223344 / ARD-1A2B3C)"
          autoComplete="off"
          className="min-h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-3.5 text-sm font-medium text-[#111827] uppercase outline-none transition placeholder:normal-case placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
        />
        <button
          type="submit"
          disabled={checking || !value.trim()}
          className="min-h-12 shrink-0 rounded-2xl bg-[#0B6B46] px-7 py-3 text-sm font-bold text-white transition hover:bg-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6B46] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {checking ? "በመፈተሽ ላይ..." : "አረጋግጥ (Check)"}
        </button>
      </form>

      {result?.kind === "success" && (
        <div role="status" className="mt-5 space-y-3">
          {result.orders.map((order) => (
            <article
              key={String(order.id)}
              className="rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#064E3B]">
                    {order.lottery_title}
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    Order ref:{" "}
                    <span className="font-mono font-bold text-[#111827]">
                      {order.order_ref}
                    </span>
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${statusTone(
                    order.status,
                  )}`}
                >
                  {statusLabel(order.status)}
                </span>
              </div>

              {order.tickets.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {order.tickets.map((ticket) => (
                    <span
                      key={String(ticket.id)}
                      className="rounded-full bg-[#FACC15] px-2.5 py-1 font-mono text-xs font-extrabold text-[#064E3B]"
                    >
                      {ticket.ticket_number}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#6B7280]">
                  ጠቅላላ (Total)
                </span>
                <span className="font-extrabold text-[#0B6B46]">
                  {order.total_amount.toLocaleString()} ብር
                </span>
              </div>

              {order.status.toLowerCase() === "rejected" && (
                <p className="mt-3 rounded-xl border border-[#DC2626]/20 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
                  Rejection reason:{" "}
                  {order.rejection_reason?.trim() ||
                    "Payment could not be verified."}
                </p>
              )}

              {order.status.toLowerCase() === "pending" && (
                <p className="mt-3 rounded-xl border border-[#FACC15]/50 bg-[#FEF9C3]/60 px-3 py-2 text-xs font-medium text-[#854D0E]">
                  ክፍያዎ በአጭር ጊዜ ተረጋግጦ ቲኬትዎ አክቲቭ ይሆናል። (Waiting for payment approval.)
                </p>
              )}

              {isCompletedLottery(order.lottery_status) &&
                (orderHasWinningTicket(order) ? (
                  <div className="mt-3 rounded-xl border border-[#0B6B46]/30 bg-[#D1FAE5] px-3 py-2.5">
                    <p className="text-sm font-extrabold text-[#064E3B]">
                      🎉 እንኳን ደስ አለዎት! አሸንፈዋል
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#0B6B46]">
                      ዕጣው አሸንፏል። ሽልማትዎን ለመቀበል{" "}
                      <a
                        href={`tel:${siteConfig.supportPhone}`}
                        className="font-bold underline"
                      >
                        {siteConfig.supportPhone}
                      </a>{" "}
                      ይደውሉ ወይም{" "}
                      <a
                        href={siteConfig.telegramUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold underline"
                      >
                        Telegram
                      </a>{" "}
                      ያግኙን።
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl border border-[#064E3B]/15 bg-[#F4F7F5] px-3 py-2 text-xs font-medium text-[#6B7280]">
                    አልተሳካም — በቀጣዩ ዙር መልካም ዕድል
                  </p>
                ))}
            </article>
          ))}
        </div>
      )}

      {result?.kind === "not-found" && (
        <div
          role="status"
          className="mt-5 flex items-center gap-3 rounded-2xl border border-[#DC2626]/20 bg-red-50 p-4 text-[#DC2626]"
        >
          <TrophyIcon className="size-5 text-[#DC2626]" />
          <div>
            <p className="font-bold">አልተገኘም (Not Found)</p>
            <p className="mt-0.5 text-sm">
              በዚህ ስልክ ቁጥር ወይም መለያ ምንም ቲኬት አልተገኘም። (No tickets found.)
            </p>
          </div>
        </div>
      )}

      {result?.kind === "error" && (
        <p
          role="alert"
          className="mt-5 rounded-2xl border border-[#DC2626]/20 bg-red-50 p-4 text-sm text-[#DC2626]"
        >
          {result.message}
        </p>
      )}
    </section>
  );
}
