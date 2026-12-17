"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TrophyIcon from "@/components/trophy-icon";
import CheckoutModal from "@/components/checkout-modal";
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
      className="size-5 text-gray-400"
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

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m5 12 4 4L19 6"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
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
        setLoadError("This lottery is closed and cannot accept ticket purchases.");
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
          Loading lottery...
        </p>
      </main>
    );
  }

  if (!lottery || loadError) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <p role="alert" className="rounded-2xl bg-white p-6 text-center text-sm text-red-700 shadow-sm">
          {loadError || "Lottery not found."}
        </p>
      </main>
    );
  }

  return (
    <>
      <main
        className={`mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 ${
          selectedNumbers.length > 0 ? "pb-32" : ""
        }`}
      >
        <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-200 sm:p-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Link
              href="/"
              aria-label="Back to home"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 transition hover:border-teal-300 hover:text-teal-700"
            >
              <ArrowLeftIcon className="size-4" />
            </Link>
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-emerald-500"
              />
              <h1 className="whitespace-nowrap text-sm font-semibold text-gray-900 sm:text-base">
                {lottery.title}
              </h1>
              <span className="whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
                {lottery.ticket_price.toLocaleString()} ETB
              </span>
            </div>
          </div>

          <div
            aria-label="Lottery view"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gray-100 p-1"
            role="group"
          >
            <button
              type="button"
              aria-pressed={mode === "prizes"}
              onClick={() => setMode("prizes")}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition sm:text-sm ${
                mode === "prizes"
                  ? "bg-gray-900 text-white shadow-sm"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-amber-50"
              }`}
            >
              <TrophyIcon className="size-4 text-amber-500" />
              Prizes
            </button>
            <button
              type="button"
              aria-pressed={mode === "numbers"}
              onClick={() => setMode("numbers")}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition sm:text-sm ${
                mode === "numbers"
                  ? "bg-gray-900 text-white shadow-sm"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <GridIcon className="size-4" />
              Numbers
            </button>
          </div>
        </section>

        {mode === "numbers" ? (
          <section
            aria-labelledby="number-picker-heading"
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
          >
            <div className="mb-4">
              <h2
                id="number-picker-heading"
                className="text-lg font-semibold text-gray-900"
              >
                Choose your numbers
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Select the tickets you want to play.
              </p>
            </div>

            <label className="relative block">
              <span className="sr-only">Search ticket numbers</span>
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                <SearchIcon />
              </span>
              <input
                type="search"
                value={search}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder="Search number (e.g. 777)"
                className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
              />
            </label>

            <div
              aria-label="Filter tickets"
              className="my-4 flex flex-wrap items-center gap-2"
              role="group"
            >
              {(
                [
                  ["available", "Available", "bg-emerald-500"],
                  ["selected", "Selected", "bg-teal-500"],
                  ["all", "All", null],
                ] as const
              ).map(([value, label, dotClass]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => changeFilter(value)}
                  className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition ${
                    filter === value
                      ? "border-teal-600 bg-teal-50 text-teal-800"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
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
              <div className="max-h-[420px] overflow-y-auto pr-1">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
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
                      className={`flex min-h-11 items-center justify-between gap-1 rounded-xl border px-2.5 text-xs transition sm:px-3 sm:text-sm ${
                        isSold
                          ? "cursor-not-allowed border-slate-200/60 bg-slate-100/80 text-slate-400"
                          : isSelected
                            ? "border-teal-600 bg-gradient-to-r from-teal-600 to-emerald-600 font-bold text-white shadow-md ring-2 ring-amber-400/50"
                            : "border-teal-200/80 bg-gradient-to-b from-white to-teal-50/70 font-bold text-slate-800 hover:border-teal-500 hover:shadow-sm"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {!isSold && !isSelected && (
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-emerald-500"
                          />
                        )}
                        <span
                          className={`truncate font-mono ${
                            isSold ? "line-through" : ""
                          }`}
                        >
                          {ticketNumber}
                        </span>
                      </span>
                      {isSelected && <CheckIcon />}
                      {isSold && (
                        <span className="text-[9px] font-semibold uppercase tracking-wide text-rose-400">
                          Sold
                        </span>
                      )}
                    </button>
                  );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                No tickets found.
              </p>
            )}
          </section>
        ) : (
          <section
            aria-labelledby="prizes-heading"
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2
                id="prizes-heading"
                className="text-lg font-semibold text-gray-900"
              >
                Prizes
              </h2>
              <button
                type="button"
                onClick={() => setMode("numbers")}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:border-teal-300 hover:text-teal-700 sm:text-sm"
              >
                <ArrowLeftIcon className="size-4" />
                Pick Numbers
              </button>
            </div>

            <table className="w-full table-auto text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-gray-500">
                  <th scope="col" className="px-2 py-3 font-medium sm:px-3">
                    Rank
                  </th>
                  <th scope="col" className="px-2 py-3 font-medium sm:px-3">
                    Prize
                  </th>
                  <th scope="col" className="px-2 py-3 font-medium sm:px-3">
                    Amount
                  </th>
                  <th scope="col" className="px-2 py-3 text-right font-medium sm:px-3">
                    Winners
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <tr>
                  <td className="px-2 py-4 font-medium text-gray-900 sm:px-3">
                    #1
                  </td>
                  <td className="px-2 py-4 text-gray-700 sm:px-3">1ኛ እጣ</td>
                  <td className="whitespace-nowrap px-2 py-4 font-semibold text-gray-900 sm:px-3">
                    30,000 ETB
                  </td>
                  <td className="px-2 py-4 text-right text-gray-700 sm:px-3">
                    1
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-4 font-medium text-gray-900 sm:px-3">
                    #2
                  </td>
                  <td className="px-2 py-4 text-gray-700 sm:px-3">2ኛ እጣ</td>
                  <td className="whitespace-nowrap px-2 py-4 font-semibold text-gray-900 sm:px-3">
                    5,000 ETB
                  </td>
                  <td className="px-2 py-4 text-right text-gray-700 sm:px-3">
                    1
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
      </main>

      {selectedNumbers.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6">
            <div className="relative min-w-0 flex-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-expanded={selectionExpanded}
                  aria-label={`${selectedNumbers.length} selected ticket${
                    selectedNumbers.length === 1 ? "" : "s"
                  }`}
                  onClick={() => setSelectionExpanded((expanded) => !expanded)}
                  className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-gray-700"
                >
                  {selectedNumbers.length} ticket
                  {selectedNumbers.length === 1 ? "" : "s"}
                  <ChevronIcon expanded={selectionExpanded} />
                </button>
                <p className="truncate text-base font-bold text-gray-900">
                  {(selectedNumbers.length * ticketPrice).toLocaleString()} ETB
                </p>
              </div>

              {selectionExpanded && (
                <div className="absolute bottom-full left-0 mb-3 max-h-48 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
                  <p className="mb-2 text-xs font-semibold text-gray-500">
                    Selected tickets
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {selectedNumbers.map((number) => (
                      <li
                        key={number}
                        className="rounded-md bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800"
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
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 sm:px-6"
            >
              Pay Now <span aria-hidden="true">-&gt;</span>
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
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </>
  );
}
