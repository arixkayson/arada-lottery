"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TicketStubDivider from "@/components/ticket-stub-divider";
import TrophyIcon from "@/components/trophy-icon";
import CheckoutModal from "@/components/checkout-modal";
import {
  daysUntilDrawAmharic,
  formatDrawDate,
  formatPrizeDisplay,
} from "@/lib/lottery-display";
import { supabase } from "../../../../lib/supabase";
import type { LotteryRow } from "../../../../lib/database.types";

type ViewMode = "numbers" | "prizes";
type TicketFilter = "available" | "selected" | "all";

function formatTicketNumber(number: number, prefix: string) {
  const cleanPrefix = prefix.trim() || "R1";
  const separator = cleanPrefix.endsWith("-") ? "" : "-";
  return `${cleanPrefix}${separator}${String(number).padStart(3, "0")}`;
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

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5 text-[#6B7280]"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        cx="10.8"
        cy="10.8"
        r="6.8"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="m16 16 4.5 4.5"
        stroke="currentColor"
        strokeLinecap="round"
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
  const [filter, setFilter] = useState<TicketFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [selectionExpanded, setSelectionExpanded] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [lottery, setLottery] = useState<LotteryRow | null>(null);
  const [soldTicketNumbers, setSoldTicketNumbers] = useState<Set<string>>(
    new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadLottery() {
      setLoading(true);
      setLoadError("");
      const databaseId = /^\d+$/.test(lotteryId)
        ? Number(lotteryId)
        : lotteryId;
      const { data: lotteryData, error: lotteryError } = await supabase
        .from("lotteries")
        .select(
          "id, title, prize_title, second_prize, ticket_price, total_tickets, prefix, status, draw_date, winning_ticket, created_at",
        )
        .eq("id", databaseId)
        .maybeSingle();

      if (cancelled) return;
      if (lotteryError) {
        setLoadError("Lottery details could not be loaded.");
        setLoading(false);
        return;
      }
      if (!lotteryData) {
        setLoadError("Lottery not found.");
        setLoading(false);
        return;
      }
      if (!["active", "open"].includes(lotteryData.status.toLowerCase())) {
        setLoadError(
          "This lottery is closed and cannot accept ticket purchases.",
        );
        setLoading(false);
        return;
      }

      const { data: tickets, error: ticketsError } = await supabase
        .from("tickets")
        .select("ticket_number")
        .eq("lottery_id", lotteryData.id)
        .neq("status", "rejected");

      if (cancelled) return;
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
  const ticketNumbers = lottery
    ? Array.from(
        { length: Math.max(lottery.total_tickets, 0) },
        (_, index) => index + 1,
      )
    : [];
  const availableTicketCount = ticketNumbers.filter(
    (number) =>
      !soldTicketNumbers.has(
        formatTicketNumber(number, lottery?.prefix ?? ""),
      ),
  ).length;

  const matchingTickets = ticketNumbers.filter((number) => {
    const isSold = lottery
      ? soldTicketNumbers.has(formatTicketNumber(number, lottery.prefix))
      : true;
    const isSelected = selectedNumbers.includes(number);
    const matchesSearch = formatTicketNumber(number, lottery?.prefix ?? "")
      .toLowerCase()
      .includes(search.trim().toLowerCase());

    if (filter === "available" && isSold) return false;
    if (filter === "selected" && !isSelected) return false;
    return matchesSearch;
  });

  function changeFilter(nextFilter: TicketFilter) {
    setFilter(nextFilter);
  }

  function changeSearch(value: string) {
    setSearch(value);
  }

  function toggleTicket(number: number) {
    setSelectedNumbers((selected) =>
      selected.includes(number)
        ? selected.filter((selectedNumber) => selectedNumber !== number)
        : [...selected, number].sort((a, b) => a - b),
    );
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

  return (
    <>
      <main
        className={`mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-7 ${
          selectedNumbers.length > 0 ? "pb-32" : ""
        }`}
      >
        <section className="mb-4 rounded-3xl bg-[#064E3B] p-5 text-white shadow-lg shadow-[#064E3B]/15 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link
                href="/"
                aria-label="Back to home"
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white hover:text-[#064E3B]"
              >
                <ArrowLeftIcon className="size-4" />
              </Link>
              <h1 className="truncate text-base font-extrabold text-white sm:text-lg">
                {lottery.title}
              </h1>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#DC2626] px-3 py-1 text-xs font-bold text-white">
              {daysUntilDrawAmharic(lottery.draw_date)}
            </span>
          </div>

          <div className="mt-5 text-center">
            <p className="text-xs font-semibold tracking-wider text-[#A7F3D0]">
              ዋናው ሽልማት
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#FACC15] sm:text-4xl">
              {formatPrizeDisplay(lottery.prize_title)}
            </p>
          </div>

          <TicketStubDivider variant="hero" />

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-[#A7F3D0]">ቲኬት</p>
              <p className="mt-1 text-base font-extrabold text-white sm:text-lg">
                {lottery.ticket_price.toLocaleString()} ብር
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium text-[#A7F3D0]">
                ዕጣ የሚወጣው
              </p>
              <p className="mt-1 text-sm font-bold text-white sm:text-base">
                {formatDrawDate(lottery.draw_date)}
              </p>
            </div>
          </div>

          <p className="mt-3 text-center text-xs font-medium text-[#D1FAE5]">
            {availableTicketCount} ከ {ticketNumbers.length} ቁጥሮች ክፍት ናቸው
          </p>
        </section>

        {mode === "numbers" ? (
          <section
            aria-labelledby="number-picker-heading"
            className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2
                id="number-picker-heading"
                className="text-lg font-extrabold text-[#111827] sm:text-xl"
              >
                ቁጥር ይምረጡ (Choose your numbers)
              </h2>
              <button
                type="button"
                onClick={() => setMode("prizes")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#064E3B]/15 bg-[#F4F7F5] px-3.5 text-xs font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white sm:text-sm"
              >
                <TrophyIcon className="size-4" />
                ሽልማቶች
              </button>
            </div>
            <p className="mb-4 text-sm text-[#6B7280]">
              መጫወት የሚፈልጉትን ቲኬት ቁጥሮች ይምረጡ።
            </p>

            <label className="relative block">
              <span className="sr-only">Search ticket numbers</span>
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center">
                <SearchIcon />
              </span>
              <input
                type="search"
                value={search}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder="ቁጥር ይፈልጉ (ለምሳሌ: 007)"
                className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] pl-11 pr-4 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
              />
            </label>

            <div
              aria-label="Filter tickets"
              className="my-4 flex flex-wrap items-center gap-2"
              role="group"
            >
              {(
                [
                  ["available", "ክፍት (Available)", "bg-[#0B6B46]"],
                  ["selected", "የተመረጡ (Selected)", "bg-[#FACC15]"],
                  ["all", "ሁሉም (All)", null],
                ] as const
              ).map(([value, label, dotClass]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => changeFilter(value)}
                  className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition sm:text-sm ${
                    filter === value
                      ? "border-[#0B6B46] bg-[#064E3B] text-white"
                      : "border-[#064E3B]/15 bg-[#F4F7F5] text-[#111827] hover:border-[#0B6B46]/40"
                  }`}
                >
                  {dotClass && (
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full ${dotClass}`}
                    />
                  )}
                  {label}
                </button>
              ))}
            </div>

            {matchingTickets.length > 0 ? (
              <div className="max-h-[440px] overflow-y-auto pr-1">
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10 sm:gap-2.5">
                  {matchingTickets.map((number) => {
                    const ticketNumber = formatTicketNumber(
                      number,
                      lottery.prefix,
                    );
                    const isSold = soldTicketNumbers.has(ticketNumber);
                    const isSelected = selectedNumbers.includes(number);

                    return (
                      <button
                        key={number}
                        type="button"
                        disabled={isSold}
                        aria-pressed={isSelected}
                        aria-label={`${ticketNumber}${
                          isSold ? ", sold" : isSelected ? ", selected" : ""
                        }`}
                        onClick={() => toggleTicket(number)}
                        className={`flex aspect-square min-h-0 items-center justify-center rounded-full border text-xs transition sm:text-sm ${
                          isSold
                            ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                            : isSelected
                              ? "border-[#FACC15] bg-[#FACC15] font-extrabold text-[#064E3B] shadow-sm ring-2 ring-[#064E3B]/20"
                              : "border-[#064E3B]/15 bg-[#F7FAF8] font-bold text-[#111827] hover:border-[#0B6B46] hover:bg-[#D1FAE5]/30"
                        }`}
                      >
                        <span
                          className={`truncate font-mono ${
                            isSold ? "line-through" : ""
                          }`}
                        >
                          {String(number).padStart(2, "0")}
                        </span>
                      </button>
                    );
                  })}
                </div>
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
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={selectionExpanded}
                  aria-label={`${selectedNumbers.length} selected ticket${
                    selectedNumbers.length === 1 ? "" : "s"
                  }`}
                  onClick={() => setSelectionExpanded((expanded) => !expanded)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-[#D1FAE5] sm:text-sm"
                >
                  {selectedNumbers.length}{" "}
                  {selectedNumbers.length === 1 ? "ቲኬት" : "ቲኬቶች"}
                  <ChevronIcon expanded={selectionExpanded} />
                </button>
                <p className="truncate text-lg font-extrabold text-[#FACC15]">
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
                        {formatTicketNumber(number, lottery.prefix)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-5 py-2.5 text-sm font-extrabold text-[#064E3B] shadow-md transition hover:bg-[#EAB308] sm:px-7"
            >
              ክፍያ ፈጽም (Pay Now) <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      )}

      {checkoutOpen && selectedNumbers.length > 0 && (
        <CheckoutModal
          selectedTickets={selectedNumbers.map((number) =>
            formatTicketNumber(number, lottery.prefix),
          )}
          totalAmount={selectedNumbers.length * ticketPrice}
          lotteryId={lottery.id}
          lotteryTitle={lottery.title}
          drawDate={lottery.draw_date}
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </>
  );
}
