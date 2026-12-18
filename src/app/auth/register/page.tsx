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
      <section className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-lg shadow-[#064E3B]/10 ring-1 ring-[#064E3B]/10">
        <div className="bg-[#064E3B] px-6 py-6 text-center text-white sm:px-8">
          <p className="text-xs font-bold tracking-widest text-[#A7F3D0] uppercase">
            አራዳ ዲጂታል ሎተሪ
          </p>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
            ይመዝገቡ (Create Account)
          </h1>
          <p className="mt-1 text-sm text-[#D1FAE5]">
            አራዳ ዲጂታል ሎተሪን ይቀላቀሉ።
          </p>
        </div>

        <div className="p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[#111827]">
                ሙሉ ስም (Full Name)
              </span>
              <input
                type="text"
                name="full-name"
                autoComplete="name"
                placeholder="ለምሳሌ: አበበ ከበደ"
                required
                className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
              />
            </label>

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

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[#111827]">
                ኢሜይል (Email){" "}
                <span className="font-normal text-[#6B7280]">(Optional)</span>
              </span>
              <input
                type="text"
                name="email"
                autoComplete="email"
                required={false}
                placeholder="name@example.com"
                className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[#111827]">
                የይለፍ ቃል (Password)
              </span>
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={6}
                placeholder="ቢያንስ 6 ፊደላት / At least 6 characters"
                required
                className="h-12 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-12 w-full rounded-2xl bg-[#FACC15] px-4 py-3 text-sm font-extrabold text-[#064E3B] shadow-sm transition hover:bg-[#EAB308] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] disabled:cursor-wait disabled:opacity-60"
            >
              {submitting ? "በመመዝገብ ላይ..." : "አካውንት ፍጠር (Create Account)"}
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
              href="/auth/login"
              className="font-bold text-[#0B6B46] hover:text-[#064E3B]"
            >
              ይግቡ (Sign In)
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
