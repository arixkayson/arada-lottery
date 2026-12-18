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
      <section className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-lg shadow-[#064E3B]/10 ring-1 ring-[#064E3B]/10">
        <div className="bg-[#064E3B] px-6 py-6 text-center text-white sm:px-8">
          <p className="text-xs font-bold tracking-widest text-[#A7F3D0] uppercase">
            አራዳ ዲጂታል ሎተሪ
          </p>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
            ይግቡ (Sign In)
          </h1>
          <p className="mt-1 text-sm text-[#D1FAE5]">
            ወደ አራዳ አካውንትዎ ይግቡ።
          </p>
        </div>

        <div className="p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[#111827]">
                ስልክ ቁጥር (Phone Number)
              </span>
              <input
                type="tel"
                name="phone"
                autoComplete="tel"
                placeholder="0911 223 344 or +251 911 223 344"
                required
                className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
              />
            </label>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-bold text-[#111827]"
              >
                የይለፍ ቃል (Password)
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={passwordVisible ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  required
                  className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 pr-12 text-sm font-medium text-[#111827] outline-none transition focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
                />
                <button
                  type="button"
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#6B7280] hover:text-[#064E3B]"
                >
                  <EyeIcon visible={passwordVisible} />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-12 w-full rounded-2xl bg-[#FACC15] px-4 py-3 text-sm font-extrabold text-[#064E3B] shadow-sm transition hover:bg-[#EAB308] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "በመግባት ላይ..." : "ይግቡ (Sign In)"}
            </button>
            {notice && (
              <p
                role={noticeIsError ? "alert" : "status"}
                className={`text-center text-sm font-medium ${noticeIsError ? "text-[#DC2626]" : "text-[#0B6B46]"}`}
              >
                {notice}
              </p>
            )}
          </form>

          <div className="mt-6 flex flex-col items-center gap-3 text-sm">
            <Link
              href="/auth/register"
              className="font-bold text-[#0B6B46] hover:text-[#064E3B]"
            >
              አዲስ አካውንት ይፍጠሩ (Create an Account)
            </Link>
            <Link href="/" className="font-medium text-[#6B7280] hover:text-[#111827]">
              ወደ መነሻ ይመለሱ (Back to Home)
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
