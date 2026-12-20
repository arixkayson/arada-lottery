"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type WinnerTickerItem = {
  key: string;
  phoneMasked: string;
  prizeDisplay: string;
  roundName: string | null;
  paid: boolean;
  when: string;
};

const INTERVAL_MS = 3500;

export default function WinnerCarousel({
  winners,
}: {
  winners: WinnerTickerItem[];
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchTimer = useRef<number | null>(null);

  useEffect(() => {
    if (paused || winners.length <= 1) return;
    const interval = window.setInterval(() => {
      setIndex((current) => (current + 1) % winners.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [paused, winners.length]);

  const pauseTouch = useCallback(() => {
    setPaused(true);
    if (touchTimer.current) window.clearTimeout(touchTimer.current);
    touchTimer.current = window.setTimeout(() => setPaused(false), 4000);
  }, []);

  const resumeTouch = useCallback(() => {
    if (touchTimer.current) {
      window.clearTimeout(touchTimer.current);
      touchTimer.current = null;
    }
    setPaused(false);
  }, []);

  if (winners.length === 0) return null;

  const winner = winners[index % winners.length];

  return (
    <div
      className="rounded-2xl bg-[#FACC15] px-3 py-2 text-[#064E3B] shadow-sm ring-1 ring-[#EAB308]/40"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={pauseTouch}
      onTouchEnd={resumeTouch}
      onTouchCancel={resumeTouch}
    >
      <div
        key={winner.key}
        className="winner-slide-in flex items-center gap-2.5"
      >
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#064E3B] text-xs text-[#FACC15]"
        >
          🏆
        </span>
        <p className="min-w-0 flex-1 truncate text-xs font-extrabold sm:text-sm">
          {winner.phoneMasked}
          {winner.roundName && (
            <span className="font-semibold opacity-75">
              {" "}
              · {winner.roundName}
            </span>
          )}
          <span className="font-bold text-[#064E3B]/80">
            {" "}
            አሸነፈ {winner.prizeDisplay}
          </span>
        </p>
        {winner.paid && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#064E3B] px-2 py-0.5 text-[9px] font-extrabold whitespace-nowrap text-white sm:text-[10px]">
            <span aria-hidden="true">✓</span> ተከፍሏል
          </span>
        )}
        {winner.when && (
          <span className="shrink-0 text-[10px] font-semibold whitespace-nowrap text-[#064E3B]/60 sm:text-[11px]">
            {winner.when}
          </span>
        )}
      </div>

      {winners.length > 1 && (
        <div
          className="mt-1.5 flex items-center justify-center gap-1"
          role="tablist"
          aria-label="Recent winners"
        >
          {winners.map((item, dotIndex) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={dotIndex === index % winners.length}
              aria-label={`Winner ${dotIndex + 1}`}
              onClick={() => setIndex(dotIndex)}
              className={`h-1 rounded-full transition-all ${
                dotIndex === index % winners.length
                  ? "w-3.5 bg-[#064E3B]"
                  : "w-1.5 bg-[#064E3B]/30 hover:bg-[#064E3B]/50"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
