import { Suspense } from "react";
import Link from "next/link";
import CountdownTimer from "@/components/countdown-timer";
import WinnerCarousel, {
  type WinnerTickerItem,
} from "@/components/winner-carousel";
import HomeTicketLookup from "@/components/home-ticket-lookup";
import {
  combineDrawDateTime,
  daysUntilDrawAmharic,
  formatDrawDate,
  formatPrizeDisplay,
} from "@/lib/lottery-display";
import { DEFAULT_SITE_SETTINGS, loadSiteSettings } from "@/lib/site-settings";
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
  | "draw_time"
  | "live_url"
  | "winner_ticket_number"
  | "winner_order_ref"
  | "winner_phone_masked"
  | "winner_video_url"
  | "drawn_at"
  | "is_featured"
  | "is_urgent"
  | "urgency_mode"
  | "is_archived"
  | "created_at"
>;

type HomeLotteriesData = {
  active: HomeLottery[];
  closed: HomeLottery[];
  takenCounts: Record<string, number>;
  error: string;
};

type RecentWinner = {
  key: string;
  phoneMasked: string;
  prizeDisplay: string;
  roundName: string | null;
  paid: boolean;
  wonAt: string;
};

const OPEN_STATUSES = ["active", "open"];
const DAY_MS = 86_400_000;

function isOpenStatus(status: string) {
  return OPEN_STATUSES.includes(status.toLowerCase());
}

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

const LOTTERY_SELECT =
  "id, title, prize_title, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, live_url, winner_ticket_number, winner_order_ref, winner_phone_masked, winner_video_url, drawn_at, is_featured, is_urgent, urgency_mode, is_archived, created_at";
const LOTTERY_SELECT_LEGACY =
  "id, title, prize_title, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, live_url, winner_ticket_number, winner_order_ref, winner_phone_masked, winner_video_url, drawn_at, is_featured, is_urgent, is_archived, created_at";

async function loadHomeLotteries(): Promise<HomeLotteriesData> {
  let { data: lotteryData, error: lotteryError } = await supabase
    .from("lotteries")
    .select(LOTTERY_SELECT)
    .order("created_at", { ascending: false });

  // Graceful fallback before the urgency_mode migration is applied.
  if (lotteryError) {
    const retry = await supabase
      .from("lotteries")
      .select(LOTTERY_SELECT_LEGACY)
      .order("created_at", { ascending: false });
    lotteryData = retry.data as unknown as typeof lotteryData;
    lotteryError = retry.error;
  }

  if (lotteryError) {
    return {
      active: [],
      closed: [],
      takenCounts: {},
      error: formatSupabaseError("lotteries", lotteryError),
    };
  }

  const allLotteries = (lotteryData ?? []) as HomeLottery[];
  const visibleLotteries = allLotteries.filter(
    (lottery) =>
      !lottery.is_archived && lottery.status.toLowerCase() !== "draft",
  );
  const activeLotteries = visibleLotteries.filter((lottery) =>
    isOpenStatus(lottery.status),
  );
  const closedLotteries = visibleLotteries.filter(
    (lottery) => !isOpenStatus(lottery.status),
  );

  const counts: Record<string, number> = {};
  const countResults = await Promise.all(
    activeLotteries.map(async (lottery) => {
      // Count only confirmed/active tickets and dedupe by ticket number so
      // rejected holds, stale pending rows, or duplicates never inflate the
      // sold count beyond the real unique tickets.
      const { data: ticketRows, error } = await supabase
        .from("tickets")
        .select("ticket_number")
        .eq("lottery_id", lottery.id)
        .in("status", ["active", "approved", "confirmed"]);
      if (error) return { lotteryId: lottery.id, count: null, error };
      const unique = new Set(
        (ticketRows ?? []).map((row) => row.ticket_number),
      );
      return { lotteryId: lottery.id, count: unique.size, error: null };
    }),
  );

  const failedCount = countResults.find((res) => res.error);
  if (failedCount?.error) {
    return {
      active: [],
      closed: [],
      takenCounts: {},
      error: formatSupabaseError("tickets", failedCount.error),
    };
  }
  for (const res of countResults) {
    counts[String(res.lotteryId)] = res.count ?? 0;
  }

  return {
    active: activeLotteries,
    closed: closedLotteries,
    takenCounts: counts,
    error: "",
  };
}

async function loadLotteryWinners(): Promise<RecentWinner[]> {
  const { data, error } = await supabase
    .from("lotteries")
    .select("id, prize_title, winner_phone_masked, drawn_at")
    .eq("status", "completed")
    .not("drawn_at", "is", null)
    .not("winner_phone_masked", "is", null)
    .order("drawn_at", { ascending: false })
    .limit(5);

  if (error || !data) return [];

  return data.map((row) => ({
    key: `lottery-${String(row.id)}`,
    phoneMasked: row.winner_phone_masked ?? "",
    prizeDisplay: formatPrizeDisplay(row.prize_title),
    roundName: null,
    paid: false,
    wonAt: row.drawn_at ?? "",
  }));
}

async function loadRecentWinners(): Promise<RecentWinner[]> {
  const { data, error } = await supabase
    .from("recent_winners")
    .select("id, phone_masked, prize_amount, round_name, paid, won_at")
    .order("won_at", { ascending: false })
    .limit(5);

  // Until the recent_winners migration is applied, fall back to winners
  // recorded on completed lottery rounds.
  if (error) return loadLotteryWinners();
  if (!data || data.length === 0) return [];

  return data.map((row) => ({
    key: `winner-${String(row.id)}`,
    phoneMasked: row.phone_masked,
    prizeDisplay: `${Number(row.prize_amount).toLocaleString()} ብር`,
    roundName: row.round_name,
    paid: row.paid === true,
    wonAt: row.won_at,
  }));
}

function drawTimestamp(lottery: HomeLottery) {
  const source = combineDrawDateTime(lottery.draw_date, lottery.draw_time);
  if (!source) return NaN;
  return new Date(source).getTime();
}

function remainingMs(lottery: HomeLottery) {
  const target = drawTimestamp(lottery);
  return Number.isFinite(target) ? target - Date.now() : NaN;
}

function urgencyMode(lottery: HomeLottery): "auto" | "urgent" | "normal" {
  const mode = lottery.urgency_mode;
  if (mode === "urgent" || mode === "normal" || mode === "auto") return mode;
  // Legacy fallback before the urgency_mode migration is applied.
  return lottery.is_urgent ? "urgent" : "auto";
}

function isUrgent(lottery: HomeLottery) {
  const mode = urgencyMode(lottery);
  if (mode === "urgent") return true;
  if (mode === "normal") return false;
  const remaining = remainingMs(lottery);
  return Number.isFinite(remaining) && remaining > 0 && remaining < DAY_MS;
}

function isNearlyFull(lottery: HomeLottery, taken: number) {
  const total = Math.max(lottery.total_tickets, 0);
  return total > 0 && taken / total >= 0.8;
}

function relativeTimeAmharic(iso: string) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const diff = Date.now() - time;
  if (diff < 0) return "አሁን";
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return "አሁን";
  if (hours < 24) return "ትናንት";
  const days = Math.floor(hours / 24);
  if (days === 1) return "ትላንት";
  return `${days} ቀን በፊት`;
}

function FeaturedLotteryCard({
  lottery,
  taken,
}: {
  lottery: HomeLottery;
  taken: number;
}) {
  const total = Math.max(lottery.total_tickets, 0);
  const available = Math.max(total - taken, 0);
  const progress = total > 0 ? Math.min((taken / total) * 100, 100) : 0;
  const urgent = isUrgent(lottery);
  const prizeDisplay = formatPrizeDisplay(lottery.prize_title);
  const prizeIsMoney = prizeDisplay.endsWith(" ብር");
  const prizeAmount = prizeIsMoney
    ? prizeDisplay.slice(0, -" ብር".length).trim()
    : prizeDisplay;

  return (
    <article className="relative overflow-hidden rounded-3xl bg-[#E5F3FF] p-4 text-[#0C4A6E] shadow-sm ring-1 ring-sky-200/70 sm:p-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-[#B5E6FF]/60 blur-2xl"
      />
      <div className="relative flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[#B5E6FF]/80 px-3 py-1 text-xs font-extrabold text-[#0C4A6E] ring-1 ring-sky-200 sm:text-sm">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[#EA580C]"
          />
          <span className="whitespace-nowrap">ትልቁ ዕጣ</span>
        </span>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          {urgent && (
            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEE2E2] px-2.5 py-1 text-[10px] font-extrabold text-[#DC2626] ring-1 ring-[#DC2626]/20 sm:px-3 sm:text-xs">
              ⏳ ጊዜው እያለቀ ነው!
            </span>
          )}
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EA580C] px-3 py-1 text-[11px] font-extrabold text-white shadow-sm sm:px-3.5 sm:text-xs">
            ቲኬት {lottery.ticket_price.toLocaleString()} ብር
          </span>
        </div>
      </div>

      <h2 className="relative mt-3 truncate text-center text-lg font-extrabold tracking-wide text-[#0C4A6E] sm:text-xl">
        {lottery.title}
      </h2>

      <div className="relative mx-auto mt-4 max-w-md">
        <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-amber-500 px-4 py-1 text-[11px] font-extrabold whitespace-nowrap text-[#0C4A6E] shadow-sm sm:text-xs">
          ዋናው ሽልማት
        </span>
        <div className="rounded-2xl border border-amber-400/90 bg-white px-4 py-5 text-center shadow-sm sm:px-6">
          <p className="text-4xl font-black tracking-wide text-[#F95700] sm:text-5xl">
            {prizeAmount}
            {prizeIsMoney && (
              <span className="ml-2 text-2xl font-extrabold text-[#0C4A6E] sm:text-3xl">
                ብር
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="relative mt-4">
        <p className="mb-2 text-center text-xs font-bold text-[#0C4A6E] sm:text-sm">
          ዕጣው እስኪወጣ
        </p>
        <CountdownTimer
          drawDate={lottery.draw_date}
          drawTime={lottery.draw_time}
          tone="sky"
        />
      </div>

      <div className="relative mt-4">
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0C4A6E]">
          <span>
            {taken.toLocaleString()} ከ {total.toLocaleString()} ተይዘዋል
          </span>
          <span>{available.toLocaleString()} ቀርተዋል</span>
        </div>
        <div
          aria-label={`${Math.round(progress)}% of tickets taken`}
          className="mt-2 h-3 overflow-hidden rounded-full bg-[#B8E4FA]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          <div
            className="h-full rounded-full bg-[#F97316] transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <Link
        href={`/lotteries/${lottery.id}`}
        prefetch={true}
        className="relative mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#E85500] px-5 py-3 text-base font-extrabold text-white shadow-md transition hover:bg-[#D14A00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
      >
        <span>ቁጥር ምረጥ</span>
        <span aria-hidden="true">→</span>
      </Link>
      <Link
        href={`/lotteries/${lottery.id}/participants`}
        prefetch={false}
        className="relative mt-2 flex items-center justify-center text-xs font-semibold text-[#0369A1] transition hover:text-[#0C4A6E] hover:underline"
      >
        የተሳታፊዎች ዝርዝር
      </Link>
    </article>
  );
}

function SecondaryLotteryCard({
  lottery,
  taken,
}: {
  lottery: HomeLottery;
  taken: number;
}) {
  const total = Math.max(lottery.total_tickets, 0);
  const available = Math.max(total - taken, 0);
  const progress = total > 0 ? Math.min((taken / total) * 100, 100) : 0;
  const urgent = isUrgent(lottery);
  const nearlyFull = isNearlyFull(lottery, taken);

  return (
    <article className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-[#064E3B] px-3 py-1 text-sm font-bold text-white">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-[#FACC15]"
            />
            <span className="truncate">{lottery.title}</span>
          </span>
          {urgent && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-extrabold text-[#DC2626] ring-1 ring-[#DC2626]/20">
              ዛሬ ይወጣል
            </span>
          )}
          {nearlyFull && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-extrabold text-[#B45309] ring-1 ring-[#F59E0B]/30">
              ሊሞላ ነው!
            </span>
          )}
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#EBF1EE] px-3 py-1 text-xs font-extrabold text-[#064E3B]">
          ቲኬት {lottery.ticket_price.toLocaleString()} ብር
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#FFFBEB] px-4 py-3 ring-1 ring-[#FACC15]/40">
        <span className="text-xs font-bold text-[#92400E]">ሽልማት</span>
        <span className="text-2xl font-black tracking-tight text-[#B45309] sm:text-4xl">
          {formatPrizeDisplay(lottery.prize_title)}
        </span>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-xs font-bold text-[#6B7280]">ዕጣው እስኪወጣ</p>
        <CountdownTimer
          drawDate={lottery.draw_date}
          drawTime={lottery.draw_time}
          tone={urgent ? "urgent" : "light"}
        />
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 text-xs font-bold">
          <span className="text-[#374151]">
            {taken.toLocaleString()} ከ {total.toLocaleString()} ተይዘዋል
          </span>
          <span className="text-[#6B7280]">
            {available.toLocaleString()} ቀርተዋል
          </span>
        </div>
        <div
          aria-label={`${Math.round(progress)}% of tickets taken`}
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#E5E7EB]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          <div
            className={`h-full rounded-full transition-all ${
              progress >= 80 ? "bg-[#DC2626]" : "bg-[#0B6B46]"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <Link
        href={`/lotteries/${lottery.id}`}
        prefetch={true}
        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B6B46] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#064E3B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6B46]"
      >
        <span>ቁጥር ምረጥ</span>
        <span aria-hidden="true">→</span>
      </Link>
      <Link
        href={`/lotteries/${lottery.id}/participants`}
        prefetch={false}
        className="mt-2.5 flex items-center justify-center text-xs font-semibold text-[#0B6B46] transition hover:text-[#064E3B] hover:underline"
      >
        የተሳታፊዎች ዝርዝር
      </Link>
    </article>
  );
}

function RecentWinnersSection() {
  return (
    <Suspense fallback={null}>
      <RecentWinnersList />
    </Suspense>
  );
}

async function RecentWinnersList() {
  const winners = await loadRecentWinners();
  if (winners.length === 0) return null;

  const items: WinnerTickerItem[] = winners.map((winner) => ({
    key: winner.key,
    phoneMasked: winner.phoneMasked,
    prizeDisplay: winner.prizeDisplay,
    roundName: winner.roundName,
    paid: winner.paid,
    when: relativeTimeAmharic(winner.wonAt),
  }));

  return (
    <section
      aria-labelledby="recent-winners-heading"
      className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h2
          id="recent-winners-heading"
          className="text-base font-extrabold tracking-tight text-[#064E3B] sm:text-lg"
        >
          የቅርብ ጊዜ አሸናፊዎች
        </h2>
        <Link
          href="/winners"
          prefetch={false}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#0B6B46] transition hover:text-[#064E3B] hover:underline"
        >
          ሁሉንም እይ <span aria-hidden="true">→</span>
        </Link>
      </div>

      <WinnerCarousel winners={items} />
    </section>
  );
}

function GuideStrip() {
  const steps = ["① ቁጥር ምረጥ", "② ክፈል", "③ ዕጣ ጠብቅ"];
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl bg-white px-4 py-3.5 text-sm font-bold text-[#064E3B] shadow-sm ring-1 ring-[#064E3B]/10 sm:text-base">
      {steps.map((step, index) => (
        <span key={step} className="inline-flex items-center gap-2">
          {index > 0 && (
            <span aria-hidden="true" className="text-[#FACC15]">
              ›
            </span>
          )}
          {step}
        </span>
      ))}
    </div>
  );
}

function closedStatusLabel(status: string) {
  switch (status.toLowerCase()) {
    case "sold_out":
      return "ተሸጦ አለቀ";
    case "paused":
      return "ለጊዜው ቆሟል";
    case "completed":
      return "ተጠናቋል";
    case "draft":
      return "ረቂቅ";
    default:
      return status;
  }
}

function closedStatusTone(status: string) {
  switch (status.toLowerCase()) {
    case "sold_out":
      return "bg-[#B45309] text-white";
    case "paused":
      return "bg-[#FACC15] text-[#064E3B]";
    case "completed":
      return "bg-[#E5E7EB] text-[#374151]";
    default:
      return "bg-[#E5E7EB] text-[#374151]";
  }
}

function ClosedLotteryCard({ lottery }: { lottery: HomeLottery }) {
  const status = lottery.status.toLowerCase();
  const isCompleted = status === "completed";

  return (
    <article className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-[#064E3B] px-3 py-1 text-sm font-bold text-white">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[#FACC15]"
          />
          <span className="truncate">{lottery.title}</span>
        </span>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${closedStatusTone(
            lottery.status,
          )}`}
        >
          {closedStatusLabel(lottery.status)}
        </span>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-[#6B7280]">ሽልማት</p>
        <p className="mt-1 text-2xl font-extrabold tracking-tight text-[#0B6B46]">
          {formatPrizeDisplay(lottery.prize_title)}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
        <span className="font-semibold">
          ዕጣ የሚወጣው: {formatDrawDate(lottery.draw_date, lottery.draw_time)}
        </span>
        {!isCompleted && (
          <span className="rounded-full bg-[#DC2626]/10 px-2.5 py-0.5 font-bold text-[#DC2626]">
            {daysUntilDrawAmharic(
              lottery.draw_date,
              lottery.draw_time,
              lottery.status,
            )}
          </span>
        )}
      </div>

      {isCompleted && (lottery.winner_ticket_number !== null || lottery.winner_phone_masked) && (
        <div className="mt-4 rounded-2xl border border-[#FACC15]/50 bg-[#FFFBEB] p-3.5">
          <p className="text-xs font-bold text-[#92400E]">
            🏆 አሸናፊ (Winner)
          </p>
          <dl className="mt-2 space-y-1 text-xs text-[#374151]">
            {lottery.winner_ticket_number !== null && (
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-[#6B7280]">የዕጣ ቁጥር</dt>
                <dd className="font-mono font-bold">
                  {lottery.winner_ticket_number}
                </dd>
              </div>
            )}
            {lottery.winner_phone_masked && (
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-[#6B7280]">ስልክ</dt>
                <dd className="font-mono font-bold">
                  {lottery.winner_phone_masked}
                </dd>
              </div>
            )}
            {lottery.drawn_at && (
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-[#6B7280]">የተወጣበት ጊዜ</dt>
                <dd className="font-semibold">{formatDrawDate(lottery.drawn_at)}</dd>
              </div>
            )}
          </dl>
          {lottery.winner_video_url && (
            <a
              href={lottery.winner_video_url}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[#0B6B46] px-3 text-xs font-bold text-white transition hover:bg-[#064E3B]"
            >
              🎥 የአሸናፊውን ስርጭት ይመልከቱ
            </a>
          )}
        </div>
      )}

      {lottery.live_url && !isCompleted && (
        <a
          href={lottery.live_url}
          target="_blank"
          rel="noreferrer"
          className="mt-4 flex min-h-10 items-center justify-center gap-1.5 rounded-2xl bg-[#0B6B46] px-4 text-sm font-bold text-white transition hover:bg-[#064E3B]"
        >
          <span aria-hidden="true" className="size-2 rounded-full bg-[#FACC15]" />
          ላይቭ ስርጭት ይመልከቱ
        </a>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/lotteries/${lottery.id}/participants`}
          prefetch={false}
          className="inline-flex min-h-9 flex-1 items-center justify-center rounded-xl border border-[#064E3B]/15 bg-[#F4F7F5] px-3 text-xs font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white"
        >
          የተሳታፊዎች ዝርዝር
        </Link>
        <Link
          href="/"
          prefetch={false}
          className="inline-flex min-h-9 flex-1 items-center justify-center rounded-xl bg-[#FACC15] px-3 text-xs font-extrabold text-[#064E3B] transition hover:bg-[#EAB308]"
        >
          ሌሎች ክፍት ዕጣዎች
        </Link>
      </div>
    </article>
  );
}

async function HomeLotteryList() {
  const { active, closed, takenCounts, error } = await loadHomeLotteries();

  if (error) {
    return (
      <p
        role="alert"
        className="rounded-3xl border border-[#DC2626]/20 bg-red-50 p-6 text-center text-sm font-medium text-[#DC2626]"
      >
        {error}
      </p>
    );
  }

  if (active.length === 0 && closed.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
        በአሁኑ ጊዜ ክፍት የሆነ ዕጣ የለም። (No active lotteries right now.)
      </div>
    );
  }

  const featuredLottery =
    active.find((lottery) => lottery.is_featured) ?? active[0] ?? null;
  const secondaryLotteries = featuredLottery
    ? active.filter((lottery) => lottery.id !== featuredLottery.id)
    : [];

  return (
    <>
      {featuredLottery && (
        <div className="space-y-3">
          <FeaturedLotteryCard
            lottery={featuredLottery}
            taken={takenCounts[String(featuredLottery.id)] ?? 0}
          />
          <RecentWinnersSection />
        </div>
      )}

      {secondaryLotteries.length > 0 && (
        <section aria-labelledby="other-lotteries-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-3 px-1">
            <h2
              id="other-lotteries-heading"
              className="text-lg font-extrabold tracking-tight text-[#064E3B] sm:text-xl"
            >
              ሌሎች ክፍት ዕጣዎች
            </h2>
            <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-[#064E3B] shadow-sm ring-1 ring-[#064E3B]/10">
              {secondaryLotteries.length} ዕጣዎች
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {secondaryLotteries.map((lottery) => (
              <SecondaryLotteryCard
                key={String(lottery.id)}
                lottery={lottery}
                taken={takenCounts[String(lottery.id)] ?? 0}
              />
            ))}
          </div>
        </section>
      )}

      {active.length === 0 && (
        <div className="rounded-3xl bg-white p-6 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
          በአሁኑ ጊዜ ክፍት የሆነ ዕጣ የለም። (No active lotteries right now.)
        </div>
      )}

      {closed.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-bold tracking-wide text-[#6B7280]">
            የተዘጉ ዕጣዎች (Closed lotteries)
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {closed.map((lottery) => (
              <ClosedLotteryCard key={String(lottery.id)} lottery={lottery} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function HomeLotteriesSkeleton() {
  return (
    <div aria-busy="true" aria-hidden="true" className="space-y-5">
      <section className="animate-pulse rounded-3xl bg-[#064E3B] p-5 shadow-lg shadow-[#064E3B]/15 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="h-8 w-32 rounded-full bg-white/15" />
          <div className="h-7 w-28 rounded-full bg-[#FACC15]/40" />
        </div>
        <div className="mx-auto mt-6 h-40 w-full max-w-md rounded-3xl bg-white/10" />
        <div className="mt-6 grid grid-cols-4 gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-16 rounded-2xl bg-white/10" />
          ))}
        </div>
        <div className="mt-5 h-12 w-full rounded-2xl bg-[#FACC15]/30" />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <section
            key={index}
            className="animate-pulse rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="h-7 w-32 rounded-full bg-[#064E3B]/15" />
              <div className="h-6 w-24 rounded-full bg-[#EBF1EE]" />
            </div>
            <div className="mt-4 h-14 rounded-2xl bg-[#FFFBEB]" />
            <div className="mt-4 grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }, (_, cell) => (
                <div key={cell} className="h-14 rounded-2xl bg-[#EBF1EE]" />
              ))}
            </div>
            <div className="mt-4 h-12 w-full rounded-2xl bg-[#EBF1EE]" />
          </section>
        ))}
      </div>
    </div>
  );
}

function HeroTitle({ title }: { title: string }) {
  const highlight = "የአንተ ቀን";
  const index = title.indexOf(highlight);

  if (index === -1) {
    return (
      <span className="bg-[linear-gradient(transparent_62%,rgba(250,204,21,0.45)_62%)]">
        {title}
      </span>
    );
  }

  return (
    <>
      {title.slice(0, index)}
      <span className="rounded-xl bg-[#FACC15] px-2 py-0.5 text-[#064E3B] shadow-sm">
        {highlight}
      </span>
      {title.slice(index + highlight.length)}
    </>
  );
}

async function HomeHero() {
  const settings = await loadSiteSettings();

  return (
    <div className="space-y-4">
      {settings.announcement_banner && (
        <div
          role="status"
          className="rounded-2xl border border-[#FACC15]/50 bg-[#FFFBEB] px-4 py-3 text-center text-sm font-semibold text-[#92400E]"
        >
          📢 {settings.announcement_banner}
        </div>
      )}
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-3 py-1 text-[11px] font-extrabold text-[#FACC15] shadow-sm sm:text-xs">
          <span aria-hidden="true">🏆</span>
          ቀጣዩ አሸናፊ አንተ ነህ
        </span>
        <h1 className="mt-3 mb-2 max-w-2xl text-2xl font-extrabold leading-snug tracking-tight text-[#064E3B] sm:text-4xl">
          <HeroTitle title={settings.hero_title} />
        </h1>
        <p className="max-w-lg text-sm leading-relaxed font-medium text-[#6B7280] sm:text-base">
          {settings.hero_subtitle}
        </p>
      </div>
    </div>
  );
}

function HomeHeroFallback() {
  return (
    <div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-3 py-1 text-[11px] font-extrabold text-[#FACC15] shadow-sm sm:text-xs">
        <span aria-hidden="true">🏆</span>
        ቀጣዩ አሸናፊ አንተ ነህ
      </span>
      <h1 className="mt-3 mb-2 max-w-xl text-2xl font-extrabold leading-snug tracking-tight text-[#064E3B] sm:text-4xl">
        <HeroTitle title={DEFAULT_SITE_SETTINGS.hero_title} />
      </h1>
      <p className="max-w-lg text-sm leading-relaxed font-medium text-[#6B7280] sm:text-base">
        {DEFAULT_SITE_SETTINGS.hero_subtitle}
      </p>
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <Suspense fallback={<HomeHeroFallback />}>
        <HomeHero />
      </Suspense>

      <section aria-labelledby="active-lottery-heading" className="space-y-5">
        <h2 id="active-lottery-heading" className="sr-only">
          Active Lotteries
        </h2>
        <Suspense fallback={<HomeLotteriesSkeleton />}>
          <HomeLotteryList />
        </Suspense>
      </section>

      <GuideStrip />

      <HomeTicketLookup />
    </main>
  );
}
