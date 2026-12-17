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

export default function RegisterPage() {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setNoticeIsError(false);
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const fullName = String(formData.get("full-name") ?? "").trim();
    const phone = normalizeEthiopianPhone(
      String(formData.get("phone") ?? ""),
    );
    const contactEmail = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    if (!isValidEthiopianPhone(phone)) {
      setNotice("Enter a valid Ethiopian mobile number.");
      setNoticeIsError(true);
      setSubmitting(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: `user${phone}@arada.com`,
        password,
        options: {
          data: {
            full_name: fullName,
            phone,
            contact_email: contactEmail || null,
          },
        },
      });

      if (error) {
        setNotice(error.message);
        setNoticeIsError(true);
        return;
      }

      if (!data.user) {
        setNotice("Account creation did not complete. Please try again.");
        setNoticeIsError(true);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Could not create your account: ${error.message}`
          : "Could not create your account. Please try again.",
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
            Create Account
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Join አራዳ Digital Lottery.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">
              Full Name
            </span>
            <input
              type="text"
              name="full-name"
              autoComplete="name"
              required
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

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
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">
              Email{" "}
              <span className="font-normal text-gray-400">(Optional)</span>
            </span>
            <input
              type="text"
              name="email"
              autoComplete="email"
              required={false}
              placeholder="name@example.com"
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">
              Password
            </span>
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={6}
              placeholder="At least 6 characters"
              required
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 w-full rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? "Creating Account..." : "Create Account"}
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
            href="/auth/login"
            className="font-semibold text-teal-700 hover:text-teal-800"
          >
            Sign In
          </Link>
          <Link href="/" className="text-gray-500 hover:text-gray-800">
            Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
