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
      className="rounded-3xl bg-[#FACC15] p-4 text-[#064E3B] shadow-sm ring-1 ring-[#EAB308]/40 sm:p-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={pauseTouch}
      onTouchEnd={resumeTouch}
      onTouchCancel={resumeTouch}
    >
      <div
        key={winner.key}
        className="winner-slide-in flex items-center gap-3"
      >
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#064E3B] text-lg text-[#FACC15]"
        >
          🏆
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">
            {winner.phoneMasked}
            {winner.roundName && (
              <span className="font-semibold opacity-75">
                {" "}
                · {winner.roundName}
              </span>
            )}
          </p>
          <p className="text-base font-extrabold sm:text-lg">
            አሸነፈ {winner.prizeDisplay}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {winner.paid && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#064E3B] px-3 py-1 text-[11px] font-extrabold whitespace-nowrap text-white">
              <span aria-hidden="true">✓</span> ተከፍሏል
            </span>
          )}
          {winner.when && (
            <span className="text-xs font-semibold text-[#064E3B]/70">
              {winner.when}
            </span>
          )}
        </div>
      </div>

      {winners.length > 1 && (
        <div
          className="mt-3 flex items-center justify-center gap-1.5"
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
              className={`h-1.5 rounded-full transition-all ${
                dotIndex === index % winners.length
                  ? "w-4 bg-[#064E3B]"
                  : "w-1.5 bg-[#064E3B]/30 hover:bg-[#064E3B]/50"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
