"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import TicketStubDivider from "@/components/ticket-stub-divider";
import TrophyIcon from "@/components/trophy-icon";
import {
  daysUntilDrawAmharic,
  formatDrawDate,
  formatPrizeDisplay,
} from "@/lib/lottery-display";
import { supabase } from "../../lib/supabase";
import type { LotteryRow } from "../../lib/database.types";

type HomeLottery = Pick<
  LotteryRow,
  | "id"
  | "title"
  | "prize_title"
  | "ticket_price"
  | "total_tickets"
  | "status"
  | "draw_date"
  | "is_featured"
  | "created_at"
>;
type CheckResult =
  | {
      kind: "winner" | "valid" | "pending";
      status: string;
      orderStatus: string;
    }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | null;

function formatSupabaseError(
  resource: string,
  error: {
    code?: string;
    message: string;
  },
) {
  if (error.code === "42501") {
    return `Supabase denied read access to ${resource} (42501). Check anon table grants and RLS policies.`;
  }
  return `Could not load ${resource}: ${error.message}`;
}

export default function Home() {
  const [lotteryOptions, setLotteryOptions] = useState<HomeLottery[]>([]);
  const [lotteries, setLotteries] = useState<HomeLottery[]>([]);
  const [takenCounts, setTakenCounts] = useState<Record<string, number>>({});
  const [lotteriesLoading, setLotteriesLoading] = useState(true);
  const [lotteriesError, setLotteriesError] = useState("");
  const [ticketNumber, setTicketNumber] = useState("");
  const [selectedLottery, setSelectedLottery] = useState("");
  const [result, setResult] = useState<CheckResult>(null);
  const [checkingTicket, setCheckingTicket] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadLotteries() {
      setLotteriesLoading(true);
      setLotteriesError("");
      const { data: lotteryData, error: lotteryError } = await supabase
        .from("lotteries")
        .select(
          "id, title, prize_title, ticket_price, total_tickets, status, draw_date, winning_ticket, is_featured, created_at",
        )
        .order("created_at", { ascending: false });

      if (cancelled) return;
      if (lotteryError) {
        setLotteriesError(formatSupabaseError("lotteries", lotteryError));
        setLotteriesLoading(false);
        return;
      }

      const allLotteries = lotteryData ?? [];
      const activeLotteries = allLotteries.filter((lottery) =>
        ["active", "open"].includes(lottery.status.toLowerCase()),
      );
      const counts: Record<string, number> = {};
      const countResults = await Promise.all(
        activeLotteries.map(async (lottery) => {
          const { count, error } = await supabase
            .from("tickets")
            .select("id", { count: "exact", head: true })
            .eq("lottery_id", lottery.id)
            .in("status", ["pending", "active"]);
          return { lotteryId: lottery.id, count, error };
        }),
      );

      if (cancelled) return;
      const failedCount = countResults.find((res) => res.error);
      if (failedCount?.error) {
        setLotteriesError(formatSupabaseError("tickets", failedCount.error));
        setLotteriesLoading(false);
        return;
      }
      for (const res of countResults) {
        counts[String(res.lotteryId)] = res.count ?? 0;
      }

      setLotteryOptions(allLotteries);
      setLotteries(activeLotteries);
      setTakenCounts(counts);
      setSelectedLottery((current) =>
        allLotteries.some((lottery) => String(lottery.id) === current)
          ? current
          : String(activeLotteries[0]?.id ?? allLotteries[0]?.id ?? ""),
      );
      setLotteriesLoading(false);
    }

    void loadLotteries();
    return () => {
      cancelled = true;
    };
  }, []);

  async function checkTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedLottery || !ticketNumber.trim()) return;

    setCheckingTicket(true);
    setResult(null);
    const rawTicket = ticketNumber.trim();
    const normalizedTicket = /^\d+$/.test(rawTicket)
      ? String(Number(rawTicket))
      : rawTicket.toUpperCase();
    try {
      const { data: ticket, error: ticketError } = await supabase
        .from("tickets")
        .select("id, order_id, ticket_number, status")
        .eq("lottery_id", selectedLottery)
        .eq("ticket_number", normalizedTicket)
        .neq("status", "rejected")
        .maybeSingle();

      if (ticketError) {
        setResult({
          kind: "error",
          message: formatSupabaseError("tickets", ticketError),
        });
        return;
      }
      if (!ticket) {
        setResult({ kind: "not-found" });
        return;
      }

      const [
        { data: order, error: orderError },
        { data: lottery, error: lotteryError },
      ] = await Promise.all([
        supabase
          .from("orders")
          .select("id, status")
          .eq("id", ticket.order_id)
          .maybeSingle(),
        supabase
          .from("lotteries")
          .select("id, winning_ticket")
          .eq("id", selectedLottery)
          .maybeSingle(),
      ]);

      const recordError = orderError ?? lotteryError;
      if (recordError) {
        setResult({
          kind: "error",
          message: formatSupabaseError("ticket records", recordError),
        });
        return;
      }
      if (!order) {
        setResult({ kind: "not-found" });
        return;
      }

      const ticketStatus = ticket.status.toLowerCase();
      const orderStatus = order.status.toLowerCase();
      const isPending =
        ticketStatus === "pending" || orderStatus === "pending";
      const isWinner =
        ticketStatus === "active" &&
        ["approved", "active"].includes(orderStatus) &&
        lottery?.winning_ticket?.toUpperCase() ===
          ticket.ticket_number.toUpperCase();
      setResult({
        kind: isPending ? "pending" : isWinner ? "winner" : "valid",
        status: ticket.status,
        orderStatus: order.status,
      });
    } catch {
      setResult({
        kind: "error",
        message: "Could not connect to Supabase. Please try again.",
      });
    } finally {
      setCheckingTicket(false);
    }
  }

  const featuredLottery =
    lotteries.find((lottery) => lottery.is_featured) ?? lotteries[0] ?? null;
  const secondaryLotteries = featuredLottery
    ? lotteries.filter((lottery) => lottery.id !== featuredLottery.id)
    : [];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
            ዕድልህን ዛሬ ቁረጥ
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            የሚፈልጉትን ቁጥር ይምረጡና በ Telebirr ወይም በባንክ በቀላሉ ይክፈሉ
          </p>
        </div>
      </div>

      <section aria-labelledby="active-lottery-heading" className="space-y-5">
        <h2 id="active-lottery-heading" className="sr-only">
          Active Lotteries
        </h2>

        {lotteriesLoading ? (
          <div className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
            ዕጣዎች በመጫን ላይ ናቸው... (Loading active lotteries...)
          </div>
        ) : lotteriesError ? (
          <p
            role="alert"
            className="rounded-3xl border border-[#DC2626]/20 bg-red-50 p-6 text-center text-sm font-medium text-[#DC2626]"
          >
            {lotteriesError}
          </p>
        ) : lotteries.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
            በአሁኑ ጊዜ ክፍት የሆነ ዕጣ የለም። (No active lotteries right now.)
          </div>
        ) : (
          <>
            {featuredLottery &&
              (() => {
                const taken = takenCounts[String(featuredLottery.id)] ?? 0;
                const total = Math.max(featuredLottery.total_tickets, 0);
                const available = Math.max(total - taken, 0);

                return (
                  <article className="relative overflow-hidden rounded-3xl bg-[#064E3B] p-5 text-white shadow-lg shadow-[#064E3B]/15 sm:p-7">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-sm font-bold text-white ring-1 ring-white/15">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full bg-[#FACC15]"
                        />
                        {featuredLottery.title}
                      </span>
                      <span className="inline-flex shrink-0 items-center rounded-full bg-[#DC2626] px-3.5 py-1 text-xs font-bold text-white shadow-sm">
                        {daysUntilDrawAmharic(featuredLottery.draw_date)}
                      </span>
                    </div>

                    <div className="mt-6 text-center sm:mt-7">
                      <p className="text-xs font-semibold tracking-wider text-[#A7F3D0] uppercase sm:text-sm">
                        ዋናው ሽልማት
                      </p>
                      <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#FACC15] sm:text-5xl">
                        {formatPrizeDisplay(featuredLottery.prize_title)}
                      </p>
                    </div>

                    <TicketStubDivider variant="hero" />

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-medium text-[#A7F3D0]">
                          ቲኬት
                        </p>
                        <p className="mt-1 text-lg font-extrabold text-white">
                          {featuredLottery.ticket_price.toLocaleString()} ብር
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-medium text-[#A7F3D0]">
                          ዕጣ የሚወጣው
                        </p>
                        <p className="mt-1 text-base font-bold text-white sm:text-lg">
                          {formatDrawDate(featuredLottery.draw_date)}
                        </p>
                      </div>
                    </div>

                    <p className="mt-4 text-center text-xs font-medium text-[#D1FAE5]">
                      {available} ከ {total} ቁጥሮች ክፍት ናቸው
                    </p>

                    <Link
                      href={`/lotteries/${featuredLottery.id}`}
                      prefetch={true}
                      className="mt-4 flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-5 py-3 text-base font-extrabold text-[#064E3B] shadow-md transition hover:bg-[#EAB308] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FACC15]"
                    >
                      <span>ቁጥር ምረጥ</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </article>
                );
              })()}

            {secondaryLotteries.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                {secondaryLotteries.map((lottery) => {
                  const taken = takenCounts[String(lottery.id)] ?? 0;
                  const total = Math.max(lottery.total_tickets, 0);
                  const progress =
                    total > 0 ? Math.min((taken / total) * 100, 100) : 0;

                  return (
                    <article
                      key={String(lottery.id)}
                      className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-bold text-[#111827]">
                          {lottery.title}
                        </h3>
                        <span className="text-xs font-semibold text-[#6B7280]">
                          {formatDrawDate(lottery.draw_date)}
                        </span>
                      </div>

                      <div className="mt-4">
                        <p className="text-xs font-medium text-[#6B7280]">
                          ሽልማት
                        </p>
                        <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#0B6B46]">
                          {formatPrizeDisplay(lottery.prize_title)}
                        </p>
                      </div>

                      <TicketStubDivider variant="light" />

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#6B7280]">
                          {taken} ከ {total} ተይዘዋል
                        </span>
                        <span className="font-bold text-[#111827]">
                          ቲኬት {lottery.ticket_price.toLocaleString()} ብር
                        </span>
                      </div>

                      <div
                        aria-label={`${Math.round(progress)}% of tickets taken`}
                        className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-[#E5E7EB]"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(progress)}
                      >
                        <div
                          className="h-full rounded-full bg-[#DC2626] transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>

                      <Link
                        href={`/lotteries/${lottery.id}`}
                        prefetch={true}
                        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B6B46] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6B46]"
                      >
                        <span>ቁጥር ምረጥ</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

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
            ዕጣውን ይምረጡ እና የቲኬት ቁጥርዎን በማስገባት ሁኔታውን ይመልከቱ።
          </p>
        </div>

        <form
          onSubmit={checkTicket}
          className="grid gap-4 md:grid-cols-[1fr_1fr_auto]"
        >
          <label className="block">
            <span className="mb-2 block text-xs font-bold text-[#111827]">
              ዕጣ (Lottery)
            </span>
            <select
              value={selectedLottery}
              onChange={(event) => {
                setSelectedLottery(event.target.value);
                setResult(null);
              }}
              className="min-h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-3.5 text-sm font-medium text-[#111827] outline-none transition focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
            >
              {lotteryOptions.map((lottery) => (
                <option key={String(lottery.id)} value={String(lottery.id)}>
                  {lottery.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-2 block text-xs font-bold text-[#111827]">
              የቲኬት ቁጥር (Ticket Number)
            </span>
            <input
              type="text"
              value={ticketNumber}
              onChange={(event) => {
                setTicketNumber(event.target.value);
                setResult(null);
              }}
              placeholder="ለምሳሌ: 7"
              autoComplete="off"
              className="min-h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-3.5 text-sm font-medium text-[#111827] uppercase outline-none transition placeholder:normal-case placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={checkingTicket || !selectedLottery}
              className="min-h-12 w-full rounded-2xl bg-[#0B6B46] px-7 py-3 text-sm font-bold text-white transition hover:bg-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6B46] disabled:cursor-not-allowed disabled:opacity-50 md:w-auto"
            >
              {checkingTicket ? "በመፈተሽ ላይ..." : "አረጋግጥ (Check)"}
            </button>
          </div>
        </form>

        {(result?.kind === "winner" ||
          result?.kind === "valid" ||
          result?.kind === "pending") && (
          <div
            role="status"
            className={`mt-5 flex items-center gap-3 rounded-2xl border p-4 ${
              result.kind === "pending"
                ? "border-[#FACC15]/60 bg-[#FEF9C3]/60 text-[#713F12]"
                : "border-[#0B6B46]/25 bg-[#D1FAE5]/45 text-[#064E3B]"
            }`}
          >
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                result.kind === "pending" ? "bg-[#FACC15]/30" : "bg-[#064E3B]"
              }`}
            >
              <TrophyIcon
                className={`size-5 ${
                  result.kind === "winner"
                    ? "text-[#FACC15]"
                    : result.kind === "pending"
                      ? "text-[#92400E]"
                      : "text-[#A7F3D0]"
                }`}
              />
            </span>
            <div>
              <p className="font-bold">
                {result.kind === "pending"
                  ? "በማረጋገጥ ላይ (Pending Verification)"
                  : result.kind === "winner"
                    ? "አሸናፊ ቲኬት! (Winner)"
                    : "ትክክለኛ ቲኬት (Valid)"}
              </p>
              <p className="text-sm">
                Ticket {result.status} · Order {result.orderStatus}
              </p>
              {result.kind === "pending" && (
                <p className="mt-1 text-sm">
                  ክፍያዎ በአጭር ጊዜ ተረጋግጦ ቲኬትዎ አክቲቭ ይሆናል።
                </p>
              )}
            </div>
          </div>
        )}

        {result?.kind === "not-found" && (
          <div
            role="status"
            className="mt-5 rounded-2xl border border-[#DC2626]/20 bg-red-50 p-4 text-[#DC2626]"
          >
            <p className="font-bold">አልተገኘም (Not Found)</p>
            <p className="mt-1 text-sm">
              ይህ የቲኬት ቁጥር በዚህ ዕጣ ውስጥ አልተገኘም።
            </p>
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
    </main>
  );
}
