"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TrophyIcon from "@/components/trophy-icon";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";

const navigationLinks = [
  { label: "Home", href: "/" },
  { label: "My Tickets", href: "/my-tickets" },
];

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
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6"
      >
        <Link href="/" className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-700">
            <TrophyIcon className="size-6 text-amber-400" />
          </span>
          <span className="text-xl font-bold tracking-tight text-gray-900">
            አራዳ
          </span>
        </Link>

        <div className="hidden items-center gap-7 md:flex">
          {navigationLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="text-sm font-medium text-gray-600 transition hover:text-emerald-700"
            >
              {item.label}
            </Link>
          ))}
          {user ? (
            <div className="flex items-center gap-3">
              <div className="max-w-44 text-right">
                <p className="truncate text-sm font-semibold text-gray-800">
                  {userName}
                </p>
                {userContact && (
                  <p className="truncate text-xs text-gray-500">{userContact}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:border-emerald-300 hover:text-emerald-700"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/auth/login"
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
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
          className="flex size-11 items-center justify-center rounded-lg border border-gray-200 text-gray-700 transition hover:bg-gray-50 md:hidden"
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
      </nav>

      {authError && (
        <p
          role="alert"
          className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-700 sm:px-6"
        >
          {authError}
        </p>
      )}

      <div
        id="mobile-navigation"
        hidden={!menuOpen}
        className="border-t border-gray-100 bg-white px-4 py-4 shadow-lg md:hidden"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-1">
          {navigationLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="rounded-lg px-3 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-emerald-700"
            >
              {item.label}
            </Link>
          ))}
          {user ? (
            <div className="mt-2 rounded-xl bg-gray-50 p-3">
              <p className="truncate text-sm font-semibold text-gray-900">
                {userName}
              </p>
              {userContact && (
                <p className="mt-0.5 truncate text-xs text-gray-500">
                  {userContact}
                </p>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-3 min-h-10 w-full rounded-lg border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 transition hover:border-emerald-300 hover:text-emerald-700"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/auth/login"
              onClick={() => setMenuOpen(false)}
              className="mt-2 rounded-lg bg-emerald-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
