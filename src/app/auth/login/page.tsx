"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from "@/lib/phone-auth";
import { supabase } from "../../../../lib/supabase";

function EyeIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      viewBox="0 0 24 24"
    >
      {visible ? (
        <>
          <path
            d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.5 0 9 7 9 7a14 14 0 0 1-3.2 3.8M6.2 6.2C3.9 7.8 3 12 3 12s3.5 7 9 7c1 0 2-.2 2.8-.6"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.7"
          />
        </>
      ) : (
        <path
          d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.7"
        />
      )}
      {!visible && (
        <circle
          cx="12"
          cy="12"
          r="2.5"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      )}
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setNotice("");
    setNoticeIsError(false);
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const phone = normalizeEthiopianPhone(
      String(formData.get("phone") ?? ""),
    );
    const password = String(formData.get("password") ?? "");

    if (!isValidEthiopianPhone(phone)) {
      setNotice("Enter a valid Ethiopian mobile number.");
      setNoticeIsError(true);
      setSubmitting(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: `user${phone}@arada.com`,
        password,
      });
      if (error) {
        setNotice(error.message);
        setNoticeIsError(true);
        return;
      }

      if (!data.session) {
        setNotice("Sign in did not create an active session. Please try again.");
        setNoticeIsError(true);
        return;
      }

      form.reset();
      router.replace("/");
      router.refresh();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Could not sign in: ${error.message}`
          : "Could not sign in. Please try again.",
      );
      setNoticeIsError(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-14">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200 sm:p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Sign In
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Sign in to continue to አራዳ.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">
              Phone Number
            </span>
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              placeholder="0911 223 344 or +251 911 223 344"
              required
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-sm font-medium text-gray-700"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={passwordVisible ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                required
                className="h-12 w-full rounded-xl border border-gray-200 px-3 pr-12 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
              />
              <button
                type="button"
                aria-label={passwordVisible ? "Hide password" : "Show password"}
                onClick={() => setPasswordVisible((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-500 hover:text-gray-800"
              >
                <EyeIcon visible={passwordVisible} />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 w-full rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? "Signing In..." : "Sign In"}
          </button>
          {notice && (
            <p
              role={noticeIsError ? "alert" : "status"}
              className={`text-center text-sm ${noticeIsError ? "text-red-700" : "text-emerald-700"}`}
            >
              {notice}
            </p>
          )}
        </form>

        <div className="mt-6 flex flex-col items-center gap-3 text-sm">
          <Link
            href="/auth/register"
            className="font-semibold text-teal-700 hover:text-teal-800"
          >
            Create an Account
          </Link>
          <Link href="/" className="text-gray-500 hover:text-gray-800">
            Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
