import { Suspense } from "react";
import Link from "next/link";
import TicketStubDivider from "@/components/ticket-stub-divider";
import HomeTicketLookup from "@/components/home-ticket-lookup";
import {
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
  | "is_archived"
  | "created_at"
>;

type HomeLotteriesData = {
  active: HomeLottery[];
  closed: HomeLottery[];
  takenCounts: Record<string, number>;
  error: string;
};

const OPEN_STATUSES = ["active", "open"];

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

async function loadHomeLotteries(): Promise<HomeLotteriesData> {
  const { data: lotteryData, error: lotteryError } = await supabase
    .from("lotteries")
    .select(
      "id, title, prize_title, ticket_price, total_tickets, prefix, status, draw_date, draw_time, winning_ticket, live_url, winner_ticket_number, winner_order_ref, winner_phone_masked, winner_video_url, drawn_at, is_featured, is_archived, created_at",
    )
    .order("created_at", { ascending: false });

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
      <Link
        href={`/lotteries/${lottery.id}/participants`}
        prefetch={false}
        className="mt-2.5 flex items-center justify-center text-xs font-semibold text-[#A7F3D0] transition hover:text-white hover:underline"
      >
        የተሳታፊዎች ዝርዝር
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
        <h1 className="mt-2 max-w-xl text-2xl font-extrabold leading-[1.15] tracking-tight text-[#064E3B] sm:text-4xl">
          <span className="bg-[linear-gradient(transparent_62%,rgba(250,204,21,0.45)_62%)]">
            {settings.hero_title}
          </span>
        </h1>
        <p className="mt-1.5 max-w-lg text-sm leading-relaxed font-medium text-[#6B7280] sm:text-base">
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
      <h1 className="mt-2 max-w-xl text-2xl font-extrabold leading-[1.15] tracking-tight text-[#064E3B] sm:text-4xl">
        <span className="bg-[linear-gradient(transparent_62%,rgba(250,204,21,0.45)_62%)]">
          {DEFAULT_SITE_SETTINGS.hero_title}
        </span>
      </h1>
      <p className="mt-1.5 max-w-lg text-sm leading-relaxed font-medium text-[#6B7280] sm:text-base">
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

      <HomeTicketLookup />
    </main>
  );
}
