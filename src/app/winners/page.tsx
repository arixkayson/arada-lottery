import { Suspense } from "react";
import Link from "next/link";
import { formatDrawDate, formatPrizeDisplay } from "@/lib/lottery-display";
import { supabase } from "../../../lib/supabase";
import type { LotteryRow } from "../../../lib/database.types";

type WinnerLottery = Pick<
  LotteryRow,
  | "id"
  | "title"
  | "prize_title"
  | "draw_date"
  | "draw_time"
  | "winner_ticket_number"
  | "winner_phone_masked"
  | "winner_video_url"
  | "drawn_at"
  | "status"
  | "is_archived"
  | "created_at"
>;

type WinnersData = {
  lotteries: WinnerLottery[];
  error: string;
};

async function loadWinners(): Promise<WinnersData> {
  const { data, error } = await supabase
    .from("lotteries")
    .select(
      "id, title, prize_title, draw_date, draw_time, winner_ticket_number, winner_phone_masked, winner_video_url, drawn_at, status, is_archived, created_at",
    )
    .order("created_at", { ascending: false });

  if (error) {
    return { lotteries: [], error: `Could not load winners: ${error.message}` };
  }

  const lotteries = ((data ?? []) as WinnerLottery[]).filter(
    (lottery) =>
      !lottery.is_archived && lottery.status.toLowerCase() === "completed",
  );

  return { lotteries, error: "" };
}

function WinnerCard({ lottery }: { lottery: WinnerLottery }) {
  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#064E3B]/10">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-[#064E3B] p-4 text-white sm:px-5">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-bold text-white ring-1 ring-white/15">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#FACC15]" />
            <span className="truncate">{lottery.title}</span>
          </span>
          <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#FACC15] sm:text-3xl">
            {formatPrizeDisplay(lottery.prize_title)}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#FACC15] px-3 py-1 text-xs font-extrabold text-[#064E3B]">
          🏆 አሸናፊ
        </span>
      </div>

      <dl className="grid gap-3 p-4 text-sm sm:grid-cols-3 sm:p-5">
        {lottery.winner_ticket_number !== null && (
          <div className="rounded-2xl bg-[#F4F7F5] px-3.5 py-3">
            <dt className="text-xs font-medium text-[#6B7280]">የዕጣ ቁጥር</dt>
            <dd className="mt-0.5 font-mono text-base font-extrabold text-[#064E3B]">
              {lottery.winner_ticket_number}
            </dd>
          </div>
        )}
        {lottery.winner_phone_masked && (
          <div className="rounded-2xl bg-[#F4F7F5] px-3.5 py-3">
            <dt className="text-xs font-medium text-[#6B7280]">ስልክ</dt>
            <dd className="mt-0.5 font-mono text-base font-extrabold text-[#064E3B]">
              {lottery.winner_phone_masked}
            </dd>
          </div>
        )}
        {lottery.drawn_at && (
          <div className="rounded-2xl bg-[#F4F7F5] px-3.5 py-3">
            <dt className="text-xs font-medium text-[#6B7280]">የተወጣበት ጊዜ</dt>
            <dd className="mt-0.5 text-sm font-bold text-[#064E3B]">
              {formatDrawDate(lottery.drawn_at)}
            </dd>
          </div>
        )}
      </dl>

      <div className="flex flex-wrap items-center gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
        {lottery.winner_video_url && (
          <a
            href={lottery.winner_video_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#0B6B46] px-4 text-sm font-bold text-white transition hover:bg-[#064E3B]"
          >
            🎥 የአሸናፊውን ስርጭት ይመልከቱ
          </a>
        )}
        <Link
          href={`/lotteries/${lottery.id}/participants`}
          prefetch={false}
          className="inline-flex min-h-10 flex-1 items-center justify-center rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 text-sm font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white"
        >
          የተሳታፊዎች ዝርዝር
        </Link>
      </div>
    </article>
  );
}

async function WinnersList() {
  const { lotteries, error } = await loadWinners();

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
      <div className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-[#064E3B]/10">
        <p className="text-4xl" aria-hidden="true">
          🏆
        </p>
        <p className="mt-3 text-base font-extrabold text-[#111827]">
          እስካሁን የተጠናቀቀ ዕጣ የለም።
        </p>
        <p className="mt-1 text-sm text-[#6B7280]">
          ያለፉ አሸናፊዎች እዚህ ይታያሉ። አሁን በክፍት ዕጣ ተሳትፈው የመጀመሪያው አሸናፊ ይሁኑ!
        </p>
        <Link
          href="/"
          prefetch={false}
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-6 text-sm font-extrabold text-[#064E3B] transition hover:bg-[#EAB308]"
        >
          ክፍት ዕጣዎችን ይመልከቱ
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {lotteries.map((lottery) => (
        <WinnerCard key={String(lottery.id)} lottery={lottery} />
      ))}
    </div>
  );
}

function WinnersSkeleton() {
  return (
    <div aria-busy="true" aria-hidden="true" className="space-y-4">
      {Array.from({ length: 2 }, (_, index) => (
        <section
          key={index}
          className="animate-pulse overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#064E3B]/10"
        >
          <div className="bg-[#064E3B] p-4 sm:px-5">
            <div className="h-7 w-40 rounded-full bg-white/15" />
            <div className="mt-3 h-9 w-48 rounded-lg bg-[#FACC15]/30" />
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
            {Array.from({ length: 3 }, (_, cell) => (
              <div key={cell} className="h-16 rounded-2xl bg-[#EBF1EE]" />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function WinnersPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/"
        prefetch={false}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B6B46] transition hover:text-[#064E3B]"
      >
        <span aria-hidden="true">←</span> ወደ መነሻ
      </Link>

      <section aria-labelledby="winners-heading" className="space-y-5">
        <div>
          <h1
            id="winners-heading"
            className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl"
          >
            ያለፉ አሸናፊዎች
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            የተጠናቀቁ ዕጣዎች አሸናፊዎች ዝርዝር። (Past winners of completed rounds.)
          </p>
        </div>

        <Suspense fallback={<WinnersSkeleton />}>
          <WinnersList />
        </Suspense>
      </section>
    </main>
  );
}
