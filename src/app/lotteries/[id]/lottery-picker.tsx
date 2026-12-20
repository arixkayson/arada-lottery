"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import TrophyIcon from "@/components/trophy-icon";
import CheckoutModal from "@/components/checkout-modal";
import { siteConfig } from "@/config/site";
import {
  daysUntilDrawAmharic,
  formatDrawDate,
  formatPrizeDisplay,
} from "@/lib/lottery-display";
import { supabase } from "../../../../lib/supabase";
import type { LotteryRow } from "../../../../lib/database.types";

type ViewMode = "numbers" | "prizes";

function formatTicketNumber(number: number) {
  return String(number);
}

// Clear Amharic reason why a lottery is currently not purchasable.
function statusNoticeAmharic(status: string) {
  switch (status.toLowerCase()) {
    case "draft":
      return "ይህ ዕጣ ገና አልተከፈተም። (This lottery is not open yet.)";
    case "paused":
      return "ይህ ዕጣ ለጊዜው ተቋርጧል። (This lottery is paused.)";
    case "sold_out":
      return "ይህ ዕጣ በሙሉ ተሽጧል። (This lottery is sold out.)";
    case "completed":
      return "ይህ ዕጣ ተጠናቋል። (This lottery is completed.)";
    default:
      return "ይህ ዕጣ ተዘግቷል። (This lottery is closed.)";
  }
}

// Short Amharic pill shown next to the countdown for non-open lotteries.
function statusBadge(status: string): { label: string; tone: string } | null {
  switch (status.toLowerCase()) {
    case "draft":
      return { label: "ረቂቅ", tone: "bg-white/15 text-[#D1FAE5]" };
    case "paused":
      return { label: "ለጊዜው ቆሟል", tone: "bg-[#FACC15] text-[#064E3B]" };
    case "sold_out":
      return { label: "ተሸጦ አለቀ", tone: "bg-[#B45309] text-white" };
    case "completed":
      return { label: "ተጠናቋል", tone: "bg-white/15 text-[#D1FAE5]" };
    default:
      return null;
  }
}

function ArrowLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m15 18-6-6 6-6M9 12h12"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function GridIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
    >
      <rect
        x="3.5"
        y="3.5"
        width="7"
        height="7"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect
        x="13.5"
        y="3.5"
        width="7"
        height="7"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect
        x="3.5"
        y="13.5"
        width="7"
        height="7"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect
        x="13.5"
        y="13.5"
        width="7"
        height="7"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m6 9 6 6 6-6"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

export default function LotteryPicker({
  lotteryId,
}: {
  lotteryId: string;
}) {
  const [mode, setMode] = useState<ViewMode>("numbers");
  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [selectionExpanded, setSelectionExpanded] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [lottery, setLottery] = useState<LotteryRow | null>(null);
  const [soldTicketNumbers, setSoldTicketNumbers] = useState<Set<string>>(
    new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadLottery() {
      setLoading(true);
      setLoadError("");
      setStatusNotice("");
      const databaseId = /^\d+$/.test(lotteryId)
        ? Number(lotteryId)
        : lotteryId;
      const [lotteryResult, ticketsResult] = await Promise.all([
        supabase
          .from("lotteries")
          .select(
            "id, title, prize_title, second_prize, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, winner_ticket_number, winner_order_ref, winner_phone_masked, winner_video_url, drawn_at, draw_method, prize_delivered, prize_delivered_at, is_featured, is_archived, is_urgent, live_url, max_tickets_per_order, created_at",
          )
          .eq("id", databaseId)
          .maybeSingle(),
        supabase
          .from("tickets")
          .select("ticket_number")
          .eq("lottery_id", databaseId)
          .neq("status", "rejected"),
      ]);

      if (cancelled) return;
      const { data: lotteryData, error: lotteryError } = lotteryResult;
      if (lotteryError) {
        setLoadError("የዕጣው ዝርዝር ሊጫን አልቻለም። (Lottery details could not be loaded.)");
        setLoading(false);
        return;
      }
      if (!lotteryData) {
        setLoadError("ዕጣው አልተገኘም። (Lottery not found.)");
        setLoading(false);
        return;
      }
      if (lotteryData.is_archived) {
        setLoadError(
          "ይህ ዕጣ ከአሁን በኋላ አይገኝም። (This lottery is no longer available.)",
        );
        setLoading(false);
        return;
      }
      if (lotteryData.status.toLowerCase() !== "open") {
        setStatusNotice(statusNoticeAmharic(lotteryData.status));
      }

      const { data: tickets, error: ticketsError } = ticketsResult;
      if (ticketsError) {
        setLoadError("Ticket availability could not be loaded.");
        setLoading(false);
        return;
      }

      setLottery(lotteryData);
      setSoldTicketNumbers(
        new Set((tickets ?? []).map((ticket) => ticket.ticket_number)),
      );
      setLoading(false);
    }

    void loadLottery();
    return () => {
      cancelled = true;
    };
  }, [lotteryId]);

  const ticketPrice = lottery?.ticket_price ?? 0;
  const ticketNumbers = useMemo(
    () =>
      lottery
        ? Array.from(
            { length: Math.max(lottery.total_tickets, 0) },
            (_, index) => index + 1,
          )
        : [],
    [lottery?.total_tickets],
  );
  const selectedNumberSet = useMemo(
    () => new Set(selectedNumbers),
    [selectedNumbers],
  );
  const availableTicketCount = useMemo(
    () =>
      ticketNumbers.filter(
        (number) => !soldTicketNumbers.has(formatTicketNumber(number)),
      ).length,
    [soldTicketNumbers, ticketNumbers],
  );

  const isPurchasable =
    !!lottery &&
    !lottery.is_archived &&
    lottery.status.toLowerCase() === "open";
  const maxTicketsPerOrder = lottery?.max_tickets_per_order ?? null;
  const reachedMaxTickets =
    maxTicketsPerOrder !== null && selectedNumbers.length >= maxTicketsPerOrder;

  function toggleTicket(number: number) {
    setSelectedNumbers((selected) => {
      if (selected.includes(number)) {
        return selected.filter((selectedNumber) => selectedNumber !== number);
      }
      if (maxTicketsPerOrder !== null && selected.length >= maxTicketsPerOrder) {
        return selected;
      }
      return [...selected, number].sort((a, b) => a - b);
    });
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <p className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
          ዕጣው በመጫን ላይ ነው... (Loading lottery...)
        </p>
      </main>
    );
  }

  if (!lottery || loadError) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <p
          role="alert"
          className="rounded-3xl border border-[#DC2626]/20 bg-white p-8 text-center text-sm font-semibold text-[#DC2626] shadow-sm"
        >
          {loadError || "Lottery not found."}
        </p>
      </main>
    );
  }

  const status = lottery.status.toLowerCase();
  const isCompleted = status === "completed";
  const isSoldOut = status === "sold_out";
  const badge = statusBadge(lottery.status);

  return (
    <>
      <main
        className={`mx-auto w-full max-w-5xl flex-1 px-3 py-3 sm:px-6 sm:py-5 ${
          selectedNumbers.length > 0 ? "pb-32" : ""
        }`}
      >
        <section className="mb-2.5 rounded-3xl bg-[#064E3B] p-2.5 text-white shadow-lg shadow-[#064E3B]/15 sm:p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href="/"
                aria-label="Back to home"
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white hover:text-[#064E3B]"
              >
                <ArrowLeftIcon className="size-3.5" />
              </Link>
              <h1 className="truncate text-sm font-extrabold text-white sm:text-base">
                {lottery.title}
              </h1>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {badge && (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${badge.tone}`}
                >
                  {badge.label}
                </span>
              )}
              {!isCompleted && (
                <span className="inline-flex items-center rounded-full bg-[#DC2626] px-2.5 py-1 text-[11px] font-bold text-white sm:text-xs">
                  {daysUntilDrawAmharic(
                    lottery.draw_date,
                    lottery.draw_time,
                    lottery.status,
                  )}
                </span>
              )}
            </div>
          </div>

          <div className="mt-1.5 text-center">
            <p className="text-[10px] font-semibold tracking-wider text-[#A7F3D0] sm:text-[11px]">
              ዋናው ሽልማት
            </p>
            <p className="text-xl font-extrabold tracking-tight text-[#FACC15] sm:text-2xl">
              {formatPrizeDisplay(lottery.prize_title)}
            </p>
          </div>

          <div
            aria-hidden="true"
            className="relative -mx-2.5 my-2 flex items-center sm:-mx-3.5"
          >
            <span className="pointer-events-none absolute -left-2.5 size-5 rounded-full bg-[#EBF1EE]" />
            <div className="mx-2.5 w-full border-t-2 border-dashed border-white/25 sm:mx-3" />
            <span className="pointer-events-none absolute -right-2.5 size-5 rounded-full bg-[#EBF1EE]" />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <p className="text-[10px] font-medium text-[#A7F3D0] sm:text-[11px]">
                ቲኬት
              </p>
              <p className="text-sm font-extrabold text-white sm:text-base">
                {lottery.ticket_price.toLocaleString()} ብር
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-medium text-[#A7F3D0] sm:text-[11px]">
                ዕጣ የሚወጣው
              </p>
              <p className="text-xs font-bold text-white sm:text-sm">
                {formatDrawDate(lottery.draw_date, lottery.draw_time)}
              </p>
            </div>
          </div>

          <p className="mt-1 text-center text-[11px] font-medium text-[#D1FAE5]">
            {availableTicketCount} ከ {ticketNumbers.length} ቁጥሮች ክፍት ናቸው
          </p>

          {lottery.live_url && (
            <a
              href={lottery.live_url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 flex min-h-8 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-white hover:text-[#064E3B] sm:text-xs"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-[#FACC15]" />
              ቀጥታ ስርጭት ይመልከቱ (Watch live)
            </a>
          )}
        </section>

        {statusNotice && (
          <p
            role="alert"
            className="mb-2.5 rounded-2xl border border-[#FACC15]/40 bg-[#FFFBEB] px-4 py-3 text-center text-sm font-semibold text-[#92400E]"
          >
            {statusNotice}
          </p>
        )}

        {isCompleted &&
          (lottery.winner_ticket_number !== null ||
            lottery.winner_phone_masked ||
            lottery.winner_video_url) && (
            <section className="mb-2.5 rounded-3xl border border-[#FACC15]/50 bg-[#FFFBEB] p-4 sm:p-5">
              <p className="text-sm font-extrabold text-[#92400E]">
                🏆 አሸናፊ (Winner)
              </p>
              <dl className="mt-3 space-y-1.5 text-sm text-[#374151]">
                {lottery.winner_ticket_number !== null && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="font-medium text-[#6B7280]">የዕጣ ቁጥር</dt>
                    <dd className="font-mono font-extrabold">
                      {lottery.winner_ticket_number}
                    </dd>
                  </div>
                )}
                {lottery.winner_phone_masked && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="font-medium text-[#6B7280]">ስልክ</dt>
                    <dd className="font-mono font-extrabold">
                      {lottery.winner_phone_masked}
                    </dd>
                  </div>
                )}
                {lottery.drawn_at && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="font-medium text-[#6B7280]">
                      የተወጣበት ጊዜ
                    </dt>
                    <dd className="font-semibold">
                      {formatDrawDate(lottery.drawn_at)}
                    </dd>
                  </div>
                )}
              </dl>
              {lottery.winner_video_url && (
                <a
                  href={lottery.winner_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex min-h-10 items-center justify-center gap-1.5 rounded-2xl bg-[#0B6B46] px-4 text-sm font-bold text-white transition hover:bg-[#064E3B]"
                >
                  🎥 የአሸናፊውን ስርጭት ይመልከቱ
                </a>
              )}
            </section>
          )}

        {(isCompleted || isSoldOut) && (
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-2xl bg-[#FACC15] px-4 text-sm font-extrabold text-[#064E3B] transition hover:bg-[#EAB308]"
            >
              ሌሎች ክፍት ዕጣዎች
            </Link>
            <a
              href={siteConfig.telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 flex-1 items-center justify-center rounded-2xl border border-[#064E3B]/15 bg-white px-4 text-sm font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white"
            >
              Telegram
            </a>
          </div>
        )}

        <div className="mb-2.5 flex justify-center">
          <Link
            href={`/lotteries/${lottery.id}/participants`}
            prefetch={false}
            className="text-xs font-bold text-[#0B6B46] underline-offset-2 hover:underline"
          >
            የተሳታፊዎች ዝርዝር (Participants)
          </Link>
        </div>

        {mode === "numbers" ? (
          <section
            aria-labelledby="number-picker-heading"
            className="rounded-2xl bg-white p-2.5 shadow-sm sm:p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <h2
                  id="number-picker-heading"
                  className="shrink-0 text-sm font-extrabold text-[#111827] sm:text-base"
                >
                  ቁጥር ይምረጡ
                </h2>
                <div className="flex items-center gap-1.5 text-[10px] font-medium text-gray-600 sm:gap-2.5 sm:text-[11px]">
                  <span className="flex items-center gap-1">
                    <span className="size-1.5 shrink-0 rounded-full bg-gray-300 sm:size-2" />
                    <span className="whitespace-nowrap">ክፍት</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="size-1.5 shrink-0 rounded-full bg-[#064E3B] sm:size-2" />
                    <span className="whitespace-nowrap">የተመረጠ</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="relative size-1.5 shrink-0 overflow-hidden rounded-full bg-gray-300 sm:size-2">
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="h-[1px] w-full rotate-45 bg-gray-500" />
                      </span>
                    </span>
                    <span className="whitespace-nowrap">የተያዘ</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMode("prizes")}
                className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#064E3B]/15 bg-[#F4F7F5] px-2.5 py-1.5 text-[11px] font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <TrophyIcon className="size-3.5 sm:size-4" />
                ሽልማቶች
              </button>
            </div>

            {maxTicketsPerOrder !== null && (
              <p
                className={`mb-3 rounded-xl px-3 py-2 text-center text-xs font-semibold ${
                  reachedMaxTickets
                    ? "bg-[#FEF3C7] text-[#92400E]"
                    : "bg-[#F4F7F5] text-[#4B5563]"
                }`}
              >
                በአንድ ግዢ ቢበዛ {maxTicketsPerOrder} ቲኬት መምረጥ ይችላሉ። (Max{" "}
                {maxTicketsPerOrder} tickets per order.)
                {reachedMaxTickets ? " ጣሪያው ላይ ደርሰዋል።" : ""}
              </p>
            )}

            {ticketNumbers.length > 0 ? (
              <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
                {ticketNumbers.map((number) => {
                  const ticketNumber = formatTicketNumber(number);

                  const isSold = soldTicketNumbers.has(ticketNumber);
                  const isSelected = selectedNumberSet.has(number);
                  const blockedByLimit =
                    reachedMaxTickets && !isSelected;
                  const isDisabled =
                    isSold || !isPurchasable || blockedByLimit;

                  return (
                    <button
                      key={number}
                      type="button"
                      disabled={isDisabled}
                      aria-pressed={isSelected}
                      aria-label={`${ticketNumber}${
                        isSold ? ", sold" : isSelected ? ", selected" : ""
                      }`}
                      onClick={() => toggleTicket(number)}
                      className={`flex aspect-square min-w-0 items-center justify-center rounded-lg border text-[11px] tabular-nums transition sm:text-xs ${
                        isSold
                          ? "cursor-not-allowed border-transparent bg-gray-100 text-gray-400"
                          : isSelected
                            ? "border-transparent bg-[#FACC15] font-bold text-gray-950 shadow-sm ring-1 ring-yellow-500/40"
                            : isDisabled
                              ? "cursor-not-allowed border-transparent bg-[#F0F4F2] font-semibold text-gray-400"
                              : "border-transparent bg-[#F0F4F2] font-semibold text-gray-800 hover:border-gray-300"
                      }`}
                    >
                      <span
                        className={`truncate font-mono ${
                          isSold ? "line-through" : ""
                        }`}
                      >
                        {ticketNumber}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-2xl bg-[#F4F7F5] px-4 py-8 text-center text-sm font-medium text-[#6B7280]">
                ምንም ቲኬት አልተገኘም። (No tickets found.)
              </p>
            )}
          </section>
        ) : (
          <section
            aria-labelledby="prizes-heading"
            className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2
                id="prizes-heading"
                className="text-lg font-extrabold text-[#111827]"
              >
                ሽልማቶች (Prizes)
              </h2>
              <button
                type="button"
                onClick={() => setMode("numbers")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#064E3B]/15 bg-[#F4F7F5] px-3.5 py-2 text-xs font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white sm:text-sm"
              >
                <GridIcon className="size-4" />
                ቁጥር ምረጥ
              </button>
            </div>

            <table className="w-full table-auto text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#064E3B]/10 text-[#6B7280]">
                  <th scope="col" className="px-2 py-3 font-semibold sm:px-3">
                    ደረጃ
                  </th>
                  <th scope="col" className="px-2 py-3 font-semibold sm:px-3">
                    ሽልማት
                  </th>
                  <th scope="col" className="px-2 py-3 font-semibold sm:px-3">
                    መጠን
                  </th>
                  <th
                    scope="col"
                    className="px-2 py-3 text-right font-semibold sm:px-3"
                  >
                    አሸናፊዎች
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <tr>
                  <td className="px-2 py-4 font-bold text-[#064E3B] sm:px-3">
                    #1
                  </td>
                  <td className="px-2 py-4 font-semibold text-[#111827] sm:px-3">
                    1ኛ እጣ
                  </td>
                  <td className="whitespace-nowrap px-2 py-4 font-extrabold text-[#0B6B46] sm:px-3">
                    {lottery.prize_title ?? "30,000 ETB"}
                  </td>
                  <td className="px-2 py-4 text-right font-semibold text-[#111827] sm:px-3">
                    1
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-4 font-bold text-[#064E3B] sm:px-3">
                    #2
                  </td>
                  <td className="px-2 py-4 font-semibold text-[#111827] sm:px-3">
                    2ኛ እጣ
                  </td>
                  <td className="whitespace-nowrap px-2 py-4 font-extrabold text-[#0B6B46] sm:px-3">
                    {lottery.second_prize
                      ? `${lottery.second_prize.toLocaleString()} ብር`
                      : "5,000 ETB"}
                  </td>
                  <td className="px-2 py-4 text-right font-semibold text-[#111827] sm:px-3">
                    1
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
      </main>

      {selectedNumbers.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-[#064E3B] text-white shadow-[0_-8px_24px_rgba(6,78,59,0.22)]">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6">
            <div className="relative min-w-0 flex-1">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  aria-expanded={selectionExpanded}
                  aria-label={`${selectedNumbers.length} selected ticket${
                    selectedNumbers.length === 1 ? "" : "s"
                  }`}
                  onClick={() => setSelectionExpanded((expanded) => !expanded)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-[#D1FAE5] sm:px-3 sm:text-sm"
                >
                  {selectedNumbers.length}{" "}
                  {selectedNumbers.length === 1 ? "ቲኬት" : "ቲኬቶች"}
                  <ChevronIcon expanded={selectionExpanded} />
                </button>
                <p className="min-w-0 whitespace-nowrap text-base font-extrabold tabular-nums text-[#FACC15] sm:text-lg">
                  {(selectedNumbers.length * ticketPrice).toLocaleString()} ብር
                </p>
              </div>

              {selectionExpanded && (
                <div className="absolute bottom-full left-0 mb-3 max-h-48 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-[#064E3B]/15 bg-white p-3.5 text-[#111827] shadow-xl">
                  <p className="mb-2 text-xs font-bold text-[#6B7280]">
                    የተመረጡ ቁጥሮች
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {selectedNumbers.map((number) => (
                      <li
                        key={number}
                        className="rounded-full bg-[#FACC15] px-2.5 py-1 font-mono text-xs font-extrabold text-[#064E3B]"
                      >
                        {formatTicketNumber(number)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl bg-[#FACC15] px-3.5 py-2.5 text-sm font-extrabold text-[#064E3B] shadow-md transition hover:bg-[#EAB308] sm:gap-2 sm:px-6"
            >
              ክፍያ ፈጽም
              <span className="hidden sm:inline">(Pay Now)</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      )}

      {checkoutOpen && selectedNumbers.length > 0 && (
        <CheckoutModal
          selectedTickets={selectedNumbers.map((number) =>
            formatTicketNumber(number),
          )}
          totalAmount={selectedNumbers.length * ticketPrice}
          lotteryId={lottery.id}
          lotteryTitle={lottery.title}
          drawDate={lottery.draw_date}
          drawTime={lottery.draw_time ?? undefined}
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </>
  );
}
