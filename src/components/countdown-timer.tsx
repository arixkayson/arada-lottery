"use client";

import { useEffect, useState } from "react";
import { combineDrawDateTime } from "@/lib/lottery-display";

type CountdownTone = "featured" | "gold" | "sky" | "light" | "urgent";

function getRemaining(targetMs: number, now: number) {
  const diff = Math.max(targetMs - now, 0);
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    seconds: Math.floor((diff % 60_000) / 1_000),
  };
}

const TONE_STYLES: Record<
  CountdownTone,
  { box: string; value: string; label: string }
> = {
  featured: {
    box: "bg-white/15 ring-1 ring-white/25",
    value: "text-[#FACC15]",
    label: "text-[#D1FAE5]",
  },
  gold: {
    box: "bg-[#FACC15] ring-1 ring-[#EAB308]/60 shadow-sm",
    value: "text-[#064E3B]",
    label: "text-[#064E3B]/70",
  },
  sky: {
    box: "bg-white shadow-sm ring-1 ring-[#B8E4FA]",
    value: "text-[#0C4A6E]",
    label: "text-[#0C4A6E]/60",
  },
  light: {
    box: "bg-[#ECFDF5] ring-1 ring-[#064E3B]/10",
    value: "text-[#064E3B]",
    label: "text-[#0B6B46]",
  },
  urgent: {
    box: "bg-[#FEF2F2] ring-1 ring-[#DC2626]/20",
    value: "text-[#DC2626]",
    label: "text-[#B91C1C]",
  },
};

const UNITS = [
  ["days", "ቀን"],
  ["hours", "ሰዓት"],
  ["minutes", "ደቂቃ"],
  ["seconds", "ሰከንድ"],
] as const;

export default function CountdownTimer({
  drawDate,
  drawTime,
  tone = "light",
}: {
  drawDate: string;
  drawTime?: string | null;
  tone?: CountdownTone;
}) {
  const targetSource = combineDrawDateTime(drawDate, drawTime);
  const targetMs = targetSource ? new Date(targetSource).getTime() : NaN;
  const valid = Number.isFinite(targetMs);

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!valid) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [valid]);

  if (!valid) return null;

  const remaining = getRemaining(targetMs, now);
  const styles = TONE_STYLES[tone];

  return (
    <div className="grid grid-cols-4 gap-2" role="timer" aria-label="Countdown to draw">
      {UNITS.map(([key, label]) => (
        <div
          key={key}
          className={`flex flex-col items-center rounded-2xl px-1 py-2 sm:py-2.5 ${styles.box}`}
        >
          <span
            className={`text-lg font-black tabular-nums sm:text-2xl ${styles.value}`}
          >
            {String(remaining[key]).padStart(2, "0")}
          </span>
          <span className={`mt-0.5 text-[9px] font-bold sm:text-[10px] ${styles.label}`}>
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}
