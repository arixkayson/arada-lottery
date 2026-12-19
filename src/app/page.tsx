import { Suspense } from "react";
import Link from "next/link";
import TicketStubDivider from "@/components/ticket-stub-divider";
import HomeTicketLookup from "@/components/home-ticket-lookup";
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
  | "draw_time"
  | "is_featured"
  | "is_archived"
  | "created_at"
>;

type HomeLotteriesData = {
  lotteries: HomeLottery[];
  takenCounts: Record<string, number>;
  error: string;
};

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

async function loadHomeLotteries(): Promise<HomeLotteriesData> {
  const { data: lotteryData, error: lotteryError } = await supabase
    .from("lotteries")
    .select(
      "id, title, prize_title, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, is_featured, is_archived, created_at",
    )
    .order("created_at", { ascending: false });

  if (lotteryError) {
    return {
      lotteries: [],
      takenCounts: {},
      error: formatSupabaseError("lotteries", lotteryError),
    };
  }

  const allLotteries = (lotteryData ?? []) as HomeLottery[];
  const activeLotteries = allLotteries.filter(
    (lottery) =>
      !lottery.is_archived &&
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

  const failedCount = countResults.find((res) => res.error);
  if (failedCount?.error) {
    return {
      lotteries: [],
      takenCounts: {},
      error: formatSupabaseError("tickets", failedCount.error),
    };
  }
  for (const res of countResults) {
    counts[String(res.lotteryId)] = res.count ?? 0;
  }

  return { lotteries: activeLotteries, takenCounts: counts, error: "" };
}

function FeaturedLotteryCard({ lottery, taken }: { lottery: HomeLottery; taken: number }) {
  const total = Math.max(lottery.total_tickets, 0);
  const available = Math.max(total - taken, 0);

  return (
    <article className="relative overflow-hidden rounded-3xl bg-[#064E3B] p-5 text-white shadow-lg shadow-[#064E3B]/15 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-sm font-bold text-white ring-1 ring-white/15">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[#FACC15]"
          />
          <span className="truncate">{lottery.title}</span>
        </span>
        <span className="inline-flex shrink-0 items-center rounded-full bg-[#DC2626] px-3.5 py-1 text-xs font-bold text-white shadow-sm">
          {daysUntilDrawAmharic(
            lottery.draw_date,
            lottery.draw_time,
            lottery.status,
          )}
        </span>
      </div>

      <div className="mt-6 text-center sm:mt-7">
        <p className="text-xs font-semibold tracking-wider text-[#A7F3D0] uppercase sm:text-sm">
          ዋናው ሽልማት
        </p>
        <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#FACC15] sm:text-5xl">
          {formatPrizeDisplay(lottery.prize_title)}
        </p>
      </div>

      <TicketStubDivider variant="hero" />

      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs font-medium text-[#A7F3D0]">ቲኬት</p>
          <p className="mt-1 text-lg font-extrabold text-white">
            {lottery.ticket_price.toLocaleString()} ብር
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium text-[#A7F3D0]">ዕጣ የሚወጣው</p>
          <p className="mt-1 text-base font-bold text-white sm:text-lg">
            {formatDrawDate(lottery.draw_date, lottery.draw_time)}
          </p>
        </div>
      </div>

      <p className="mt-4 text-center text-xs font-medium text-[#D1FAE5]">
        {available} ከ {total} ቁጥሮች ክፍት ናቸው
      </p>

      <Link
        href={`/lotteries/${lottery.id}`}
        prefetch={true}
        className="mt-4 flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-5 py-3 text-base font-extrabold text-[#064E3B] shadow-md transition hover:bg-[#EAB308] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FACC15]"
      >
        <span>ቁጥር ምረጥ</span>
        <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}

function SecondaryLotteryCard({ lottery, taken }: { lottery: HomeLottery; taken: number }) {
  const total = Math.max(lottery.total_tickets, 0);
  const progress = total > 0 ? Math.min((taken / total) * 100, 100) : 0;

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
        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#6B7280]">
          {formatDrawDate(lottery.draw_date, lottery.draw_time)}
        </span>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-[#6B7280]">ሽልማት</p>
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
}

async function HomeLotteryList() {
  const { lotteries, takenCounts, error } = await loadHomeLotteries();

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

  if (lotteries.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center text-sm font-medium text-[#6B7280] shadow-sm ring-1 ring-[#064E3B]/10">
        በአሁኑ ጊዜ ክፍት የሆነ ዕጣ የለም። (No active lotteries right now.)
      </div>
    );
  }

  const featuredLottery =
    lotteries.find((lottery) => lottery.is_featured) ?? lotteries[0] ?? null;
  const secondaryLotteries = featuredLottery
    ? lotteries.filter((lottery) => lottery.id !== featuredLottery.id)
    : [];

  return (
    <>
      {featuredLottery && (
        <FeaturedLotteryCard
          lottery={featuredLottery}
          taken={takenCounts[String(featuredLottery.id)] ?? 0}
        />
      )}

      {secondaryLotteries.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {secondaryLotteries.map((lottery) => (
            <SecondaryLotteryCard
              key={String(lottery.id)}
              lottery={lottery}
              taken={takenCounts[String(lottery.id)] ?? 0}
            />
          ))}
        </div>
      )}
    </>
  );
}

function HomeLotteriesSkeleton() {
  return (
    <div aria-busy="true" aria-hidden="true" className="space-y-5">
      <section className="animate-pulse rounded-3xl bg-[#064E3B] p-5 shadow-lg shadow-[#064E3B]/15 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="h-8 w-40 rounded-full bg-white/15" />
          <div className="h-7 w-24 rounded-full bg-[#DC2626]/70" />
        </div>
        <div className="mx-auto mt-6 h-11 w-2/3 rounded-xl bg-[#FACC15]/30" />
        <div className="my-6 border-t-2 border-dashed border-white/20" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-10 w-28 rounded-lg bg-white/15" />
          <div className="ml-auto h-10 w-32 rounded-lg bg-white/15" />
        </div>
        <div className="mt-4 h-12 w-full rounded-2xl bg-[#FACC15]/30" />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <section
            key={index}
            className="animate-pulse rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="h-7 w-32 rounded-full bg-[#064E3B]/15" />
              <div className="h-5 w-20 rounded-full bg-[#EBF1EE]" />
            </div>
            <div className="mt-4 h-3 w-16 rounded bg-[#EBF1EE]" />
            <div className="mt-2 h-9 w-40 rounded-lg bg-[#EBF1EE]" />
            <div className="my-5 border-t-2 border-dashed border-[#064E3B]/10" />
            <div className="h-4 w-full rounded bg-[#EBF1EE]" />
            <div className="mt-2.5 h-2.5 w-full rounded-full bg-[#EBF1EE]" />
            <div className="mt-5 h-12 w-full rounded-2xl bg-[#EBF1EE]" />
          </section>
        ))}
      </div>
    </div>
  );
}

export default function Home() {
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
        <Suspense fallback={<HomeLotteriesSkeleton />}>
          <HomeLotteryList />
        </Suspense>
      </section>

      <HomeTicketLookup />
    </main>
  );
}
