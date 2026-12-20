"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TrophyIcon from "@/components/trophy-icon";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

function TicketIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v1.8a1.7 1.7 0 0 0 0 3.4v1.8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-1.8a1.7 1.7 0 0 0 0-3.4V8.5Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path
        d="M9.5 6v12"
        stroke="currentColor"
        strokeDasharray="2 2.5"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthError("");
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signOut() {
    setAuthError("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setAuthError(`Could not sign out: ${error.message}`);
        return;
      }
      setMenuOpen(false);
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? `Could not sign out: ${error.message}`
          : "Could not sign out. Please try again.",
      );
    }
  }

  const userPhone =
    (typeof user?.user_metadata.phone === "string" &&
      user.user_metadata.phone.trim()) ||
    user?.phone;
  const userName =
    (typeof user?.user_metadata.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user?.user_metadata.name === "string" &&
      user.user_metadata.name.trim()) ||
    userPhone ||
    "Account";
  const userContact = userPhone;

  return (
    <header className="sticky top-0 z-30 border-b border-[#064E3B]/10 bg-[#EBF1EE]/95 backdrop-blur">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 sm:px-6"
      >
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center gap-2 whitespace-nowrap"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/arada-logo.png"
            alt="አራዳ ዲጂታል ሎተሪ logo"
            width={48}
            height={48}
            className="h-10 w-auto shrink-0 object-contain sm:h-12"
          />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="whitespace-nowrap text-base font-extrabold tracking-tight text-[#064E3B] sm:text-xl">
              አራዳ
            </span>
            <span className="whitespace-nowrap text-[10px] leading-tight font-semibold text-[#0B6B46] sm:text-xs">
              ዲጂታል ሎተሪ
            </span>
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap sm:gap-2">
          <span className="hidden text-xs font-medium text-[#6B7280] sm:inline">
            በ Telebirr ወይም በባንክ
          </span>

          <Link
            href="/winners"
            className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#064E3B]/15 bg-white px-2 py-1 text-[11px] font-bold text-[#064E3B] shadow-xs transition hover:border-[#0B6B46] hover:bg-[#064E3B] hover:text-white sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-sm"
          >
            <TrophyIcon className="size-3.5 shrink-0 text-[#0B6B46] sm:size-4" />
            <span className="whitespace-nowrap">አሸናፊዎች</span>
          </Link>

          <Link
            href="/my-tickets"
            className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#064E3B]/15 bg-white px-2 py-1 text-[11px] font-bold text-[#064E3B] shadow-xs transition hover:border-[#0B6B46] hover:bg-[#064E3B] hover:text-white sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-sm"
          >
            <TicketIcon className="size-3.5 shrink-0 text-[#0B6B46] sm:size-4" />
            <span className="whitespace-nowrap">የእኔ ቲኬቶች</span>
          </Link>

          <div className="hidden items-center gap-2.5 md:flex">
            {user ? (
              <div className="flex items-center gap-2.5">
                <div className="max-w-40 text-right">
                  <p className="truncate text-xs font-bold text-[#111827]">
                    {userName}
                  </p>
                  {userContact && (
                    <p className="truncate text-[11px] text-[#6B7280]">
                      {userContact}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="min-h-10 rounded-full border border-[#064E3B]/15 bg-white px-4 py-2 text-xs font-semibold text-[#111827] transition hover:border-[#0B6B46] hover:text-[#064E3B]"
                >
                  Logout
                </button>
              </div>
            ) : (
              <Link
                href="/auth/login"
                className="inline-flex min-h-10 items-center rounded-full bg-[#0B6B46] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#064E3B] sm:text-sm"
              >
                Sign In
              </Link>
            )}
          </div>

          <button
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex size-10 items-center justify-center rounded-full border border-[#064E3B]/15 bg-white text-[#064E3B] transition hover:bg-[#064E3B]/5 md:hidden"
          >
            {menuOpen ? (
              <svg
                aria-hidden="true"
                className="size-5"
                fill="none"
                viewBox="0 0 24 24"
              >
                <path
                  d="m6 6 12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                className="size-5"
                fill="none"
                viewBox="0 0 24 24"
              >
                <path
                  d="M4 7h16M4 12h16M4 17h16"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                />
              </svg>
            )}
          </button>
        </div>
      </nav>

      {authError && (
        <p
          role="alert"
          className="mx-auto max-w-5xl px-4 pb-3 text-sm text-[#DC2626] sm:px-6"
        >
          {authError}
        </p>
      )}

      <div
        id="mobile-navigation"
        hidden={!menuOpen}
        className="border-t border-[#064E3B]/10 bg-white px-4 py-4 shadow-lg md:hidden"
      >
        <div className="mx-auto flex max-w-5xl flex-col gap-1.5">
          <p className="px-3 pb-1 text-xs font-medium text-[#6B7280]">
            በ Telebirr ወይም በባንክ
          </p>
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#111827] transition hover:bg-[#EBF1EE] hover:text-[#064E3B]"
          >
            Home / መነሻ
          </Link>
          <Link
            href="/winners"
            onClick={() => setMenuOpen(false)}
            className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#111827] transition hover:bg-[#EBF1EE] hover:text-[#064E3B]"
          >
            አሸናፊዎች (Winners)
          </Link>
          <Link
            href="/my-tickets"
            onClick={() => setMenuOpen(false)}
            className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#111827] transition hover:bg-[#EBF1EE] hover:text-[#064E3B]"
          >
            የእኔ ቲኬቶች (My Tickets)
          </Link>
          {user ? (
            <div className="mt-2 rounded-2xl bg-[#EBF1EE] p-3">
              <p className="truncate text-sm font-bold text-[#111827]">
                {userName}
              </p>
              {userContact && (
                <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                  {userContact}
                </p>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-3 min-h-10 w-full rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-semibold text-[#111827] transition hover:border-[#0B6B46] hover:text-[#064E3B]"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/auth/login"
              onClick={() => setMenuOpen(false)}
              className="mt-2 rounded-xl bg-[#0B6B46] px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-[#064E3B]"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
