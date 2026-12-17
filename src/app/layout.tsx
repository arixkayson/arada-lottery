import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import TrophyIcon from "@/components/trophy-icon";
import { siteConfig } from "@/lib/site-config";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "አራዳ Digital Lottery",
  description: "Buy lottery tickets online with አራዳ Digital Lottery.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <div className="bg-gray-900 px-4 py-3 text-gray-100">
          <div className="mx-auto grid max-w-6xl grid-cols-2 items-stretch gap-3">
            <a
              href={siteConfig.telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 px-1.5 py-1.5 text-xs font-semibold text-sky-100 transition hover:border-sky-300/60 hover:bg-sky-500/20"
            >
              <svg
                aria-hidden="true"
                className="size-4"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M21.7 4.3a1 1 0 0 0-1.04-.17L2.9 11.02a1.2 1.2 0 0 0 .1 2.26l4.37 1.48 1.65 5.06a1.2 1.2 0 0 0 2.08.4l2.51-3.12 4.68 3.42a1.2 1.2 0 0 0 1.88-.72l2.2-14.4a1 1 0 0 0-.67-1.1ZM9.1 14.35l8.4-6.73-6.94 8.3-.35 2.44-1.11-3.4Zm8.98 5.23-5.01-3.67 5.66-6.77-1.65 10.44Z" />
              </svg>
              Join Telegram
            </a>
            <a
              href={`tel:${siteConfig.supportPhone}`}
              className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border border-emerald-500/40 bg-emerald-900/70 px-1.5 py-1.5 text-center transition-colors hover:bg-emerald-900"
              aria-label={`Call Support at ${siteConfig.supportPhone}`}
            >
              <span className="text-[9px] font-medium leading-none text-emerald-100/70">
                Have a Question?
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold leading-none text-emerald-100">
                <svg
                  aria-hidden="true"
                  className="size-4 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M5 4h3l2 5-2 1.5a15 15 0 0 0 5.5 5.5L17 14l3 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
                {siteConfig.supportPhone}
              </span>
            </a>
          </div>
        </div>
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="bg-gray-900 text-gray-200">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-5 py-8 text-center sm:px-6">
            <div className="flex items-center justify-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-700">
                <TrophyIcon className="size-6 text-amber-400" />
              </span>
              <span className="text-sm font-bold tracking-wide text-white">
                አራዳ DIGITAL LOTTERY
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
              <a
                className="hover:text-white"
                href={`tel:${siteConfig.supportPhone}`}
              >
                {siteConfig.supportPhone}
              </a>
            </div>
            <p className="text-xs text-gray-400">
              © 2026 አራዳ Digital Lottery
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
