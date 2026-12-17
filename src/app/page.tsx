"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import TrophyIcon from "@/components/trophy-icon";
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
  | "created_at"
>;
type CheckResult =
  | {
      kind: "winner" | "valid" | "pending";
      status: string;
      orderStatus: string;
      orderRef: string;
    }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | null;

function formatSupabaseError(resource: string, error: {
  code?: string;
  message: string;
}) {
  if (error.code === "42501") {
    return `Supabase denied read access to ${resource} (42501). Check anon table grants and RLS policies.`;
  }
  return `Could not load ${resource}: ${error.message}`;
}

function formatDrawDate(drawDate: string) {
  const date = new Date(drawDate);
  return Number.isNaN(date.getTime())
    ? drawDate
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function daysUntilDraw(drawDate: string) {
  const time = new Date(drawDate).getTime();
  if (Number.isNaN(time)) return "—";
  const days = Math.ceil((time - Date.now()) / 86_400_000);
  return days > 0 ? `${days}d left` : "Draw closed";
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
          "id, title, prize_title, ticket_price, total_tickets, status, draw_date, winning_ticket, created_at",
        )
        .order("created_at", { ascending: false });

      if (cancelled) return;
      if (lotteryError) {
        setLotteriesError(
          formatSupabaseError("lotteries", lotteryError),
        );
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
      const failedCount = countResults.find((result) => result.error);
      if (failedCount?.error) {
        setLotteriesError(
          formatSupabaseError("tickets", failedCount.error),
        );
        setLotteriesLoading(false);
        return;
      }
      for (const result of countResults) {
        counts[String(result.lotteryId)] = result.count ?? 0;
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
    const normalizedTicket = ticketNumber.trim().toUpperCase();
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
          .select("id, order_ref, status")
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
        orderRef: order.order_ref,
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

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
        <div className="grid items-center gap-3 md:grid-cols-[1fr_auto]">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                አራዳ
              </h1>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 sm:text-sm">
                አራዳ ዲጂታል ሎተሪ
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-gray-800 sm:text-xl">
              Buy Lottery Tickets Online
            </h2>
            <p className="mt-1 max-w-xl text-sm leading-5 text-gray-600">
              Pick numbers and pay with Telebirr or Bank.
            </p>
          </div>
          {lotteries[0] ? (
            <Link
              href={`/lotteries/${lotteries[0].id}`}
              className="inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              Buy Tickets Now
            </Link>
          ) : (
            <button
              type="button"
              disabled
              aria-label="Buy Tickets Now is unavailable until an open lottery loads"
              className="inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed"
            >
              Buy Tickets Now
            </button>
          )}
        </div>
      </section>

      <section
        aria-labelledby="active-lottery-heading"
        className="mb-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200 sm:p-6"
      >
        <div className="mb-4 flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-emerald-500"
          />
          <h2
            id="active-lottery-heading"
            className="text-base font-semibold text-gray-900"
          >
            Active Lottery
          </h2>
        </div>

        {lotteriesLoading ? (
          <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
            Loading active lotteries...
          </p>
        ) : lotteriesError ? (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-6 text-center text-sm text-red-700">
            {lotteriesError}
          </p>
        ) : lotteries.length === 0 ? (
          <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
            No active lotteries right now.
          </p>
        ) : (
          <div className="space-y-4">
            {lotteries.map((lottery) => {
              const taken = takenCounts[String(lottery.id)] ?? 0;
              const total = Math.max(lottery.total_tickets, 0);
              const available = Math.max(total - taken, 0);
              const progress = total > 0 ? Math.min((taken / total) * 100, 100) : 0;

              return (
                <article
                  key={String(lottery.id)}
                  className="rounded-xl border border-gray-100 p-4"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-gray-600">
                        {lottery.title}
                      </p>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
                        <TrophyIcon className="size-4 text-amber-500" />
                        <span className="text-sm font-medium">
                          {lottery.prize_title ?? "Prize details"}
                        </span>
                      </span>
                    </div>
                    <Link
                      href={`/lotteries/${lottery.id}`}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      Buy <span aria-hidden="true">-&gt;</span>
                    </Link>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2.5">
                      <span aria-hidden="true" className="text-lg text-emerald-700">
                        ETB
                      </span>
                      <div>
                        <p className="text-xs text-gray-500">Ticket price</p>
                        <p className="text-sm font-medium text-gray-900">
                          {lottery.ticket_price.toLocaleString()} ETB
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2.5">
                      <span aria-hidden="true" className="text-lg text-emerald-700">
                        ◷
                      </span>
                      <div>
                        <p className="text-xs text-gray-500">Draw date</p>
                        <p className="text-sm font-medium text-gray-900">
                          {formatDrawDate(lottery.draw_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2.5">
                      <span aria-hidden="true" className="text-lg text-emerald-700">
                        {available}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex justify-between gap-2 text-xs">
                          <span className="text-gray-500">Tickets available</span>
                          <span className="font-medium text-gray-700">
                            {taken}/{total} taken
                          </span>
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-gray-900">
                          {available} of {total} remaining · {daysUntilDraw(lottery.draw_date)}
                        </p>
                        <div
                          aria-label={`${Math.round(progress)}% of tickets taken`}
                          className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(progress)}
                        >
                          <div
                            className="h-full rounded-full bg-emerald-600 transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        aria-labelledby="check-ticket-heading"
        className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200 sm:p-8"
      >
        <div className="mb-6">
          <h2
            id="check-ticket-heading"
            className="text-xl font-bold text-gray-900"
          >
            Check Your Ticket
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Select a lottery and enter your ticket number to check its status.
          </p>
        </div>

        <form
          onSubmit={checkTicket}
          className="grid gap-4 md:grid-cols-[1fr_1fr_auto]"
        >
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              Lottery
            </span>
            <select
              value={selectedLottery}
              onChange={(event) => {
                setSelectedLottery(event.target.value);
                setResult(null);
              }}
              className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-gray-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            >
              {lotteryOptions.map((lottery) => (
                <option key={String(lottery.id)} value={String(lottery.id)}>
                  {lottery.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              Ticket Number
            </span>
            <input
              type="text"
              value={ticketNumber}
              onChange={(event) => {
                setTicketNumber(event.target.value);
                setResult(null);
              }}
              placeholder="E.G. NY26-0016"
              autoComplete="off"
              className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-gray-900 uppercase outline-none placeholder:normal-case placeholder:text-gray-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={checkingTicket || !selectedLottery}
              className="min-h-12 w-full rounded-xl bg-emerald-600 px-7 py-3 font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 md:w-auto"
            >
              {checkingTicket ? "Checking..." : "Check"}
            </button>
          </div>
        </form>

        {(result?.kind === "winner" ||
          result?.kind === "valid" ||
          result?.kind === "pending") && (
          <div
            role="status"
            className={`mt-5 flex items-center gap-3 rounded-xl border p-4 ${
              result.kind === "pending"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <span
              className={`flex size-9 items-center justify-center rounded-full ${
                result.kind === "pending"
                  ? "bg-amber-100"
                  : "bg-emerald-100"
              }`}
            >
              <TrophyIcon
                className={`size-5 ${
                  result.kind === "winner"
                    ? "text-amber-500"
                    : result.kind === "pending"
                      ? "text-amber-700"
                      : "text-emerald-700"
                }`}
              />
            </span>
            <div>
              <p className="font-semibold">
                {result.kind === "pending"
                  ? "Pending Verification"
                  : result.kind}
              </p>
              <p className="text-sm">
                {result.orderRef} · Ticket {result.status} · Order{" "}
                {result.orderStatus}
              </p>
              {result.kind === "pending" && (
                <p className="mt-1 text-sm">
                  Your payment is awaiting verification.
                </p>
              )}
            </div>
          </div>
        )}

        {result?.kind === "not-found" && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
          >
            <p className="font-semibold">Not Found</p>
            <p className="mt-1 text-sm">
              Ticket number not found in this lottery.
            </p>
          </div>
        )}
        {result?.kind === "error" && (
          <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {result.message}
          </p>
        )}
      </section>
    </main>
  );
}
