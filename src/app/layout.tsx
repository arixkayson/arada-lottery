import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Geist_Mono, Inter, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import TrophyIcon from "@/components/trophy-icon";
import { siteConfig } from "@/lib/site-config";
import { loadSiteSettings } from "@/lib/site-settings";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const notoSansEthiopic = Noto_Sans_Ethiopic({
  variable: "--font-ethiopic",
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "አራዳ Digital Lottery",
  description: "Buy lottery tickets online with አራዳ Digital Lottery.",
};

function ContactBar({
  telegramUrl,
  supportPhone,
}: {
  telegramUrl: string;
  supportPhone: string;
}) {
  return (
    <div className="bg-[#064E3B] px-2 py-2 text-white sm:px-4">
      <div className="mx-auto flex max-w-5xl flex-nowrap items-center justify-center gap-1.5 sm:gap-2.5">
        <a
          href={telegramUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-[#064E3B] shadow-sm transition hover:bg-[#FACC15] hover:text-[#064E3B] sm:px-3.5 sm:text-sm"
        >
          <svg
            aria-hidden="true"
            className="size-4 shrink-0"
            fill="currentColor"
            viewBox="0 0 24 24"
          >
            <path d="M21.7 4.3a1 1 0 0 0-1.04-.17L2.9 11.02a1.2 1.2 0 0 0 .1 2.26l4.37 1.48 1.65 5.06a1.2 1.2 0 0 0 2.08.4l2.51-3.12 4.68 3.42a1.2 1.2 0 0 0 1.88-.72l2.2-14.4a1 1 0 0 0-.67-1.1ZM9.1 14.35l8.4-6.73-6.94 8.3-.35 2.44-1.11-3.4Zm8.98 5.23-5.01-3.67 5.66-6.77-1.65 10.44Z" />
          </svg>
          Join Telegram
        </a>
        <a
          href={`tel:${supportPhone}`}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#FACC15] px-2.5 py-1 text-[#064E3B] shadow-sm transition hover:bg-[#EAB308] sm:px-3.5"
          aria-label={`ጥያቄ አለዎት? Call Support at ${supportPhone}`}
        >
          <svg
            aria-hidden="true"
            className="size-3.5 shrink-0 sm:size-4"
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
          <span className="flex flex-col items-start leading-none">
            <span className="text-[9px] leading-tight font-bold opacity-85 sm:text-[10px]">
              ጥያቄ አለዎት? · እርዳታ
            </span>
            <span className="text-[11px] leading-tight font-bold sm:text-xs">
              {supportPhone}
            </span>
          </span>
        </a>
      </div>
    </div>
  );
}

async function SiteContactBar() {
  const settings = await loadSiteSettings();
  return (
    <ContactBar
      telegramUrl={settings.telegram_url}
      supportPhone={settings.support_phone}
    />
  );
}

function SiteFooterContent({
  telegramUrl,
  supportPhone,
}: {
  telegramUrl: string;
  supportPhone: string;
}) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-5 py-8 text-center sm:px-6">
      <div className="flex items-center justify-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-[#0B6B46] ring-1 ring-white/15">
          <TrophyIcon className="size-6 text-[#FACC15]" />
        </span>
        <div className="text-left">
          <span className="block text-base font-extrabold tracking-wide text-white">
            አራዳ
          </span>
          <span className="block text-[11px] font-semibold tracking-wider text-[#A7F3D0]">
            DIGITAL LOTTERY
          </span>
        </div>
      </div>
      <nav
        aria-label="Footer navigation"
        className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm"
      >
        <Link
          href="/"
          className="font-medium text-white transition hover:text-[#FACC15]"
        >
          መነሻ (Home)
        </Link>
        <Link
          href="/winners"
          className="font-medium text-[#A7F3D0] transition hover:text-[#FACC15]"
        >
          አሸናፊዎች (Winners)
        </Link>
        <Link
          href="/my-tickets"
          className="whitespace-nowrap font-medium text-[#A7F3D0] transition hover:text-[#FACC15]"
        >
          የእኔ ቲኬቶች
        </Link>
      </nav>
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
        <a
          className="font-medium text-white transition hover:text-[#FACC15]"
          href={`tel:${supportPhone}`}
        >
          {supportPhone}
        </a>
        <a
          className="font-medium text-[#A7F3D0] transition hover:text-[#FACC15]"
          href={telegramUrl}
          target="_blank"
          rel="noreferrer"
        >
          Telegram
        </a>
      </div>
      <p className="text-xs text-[#A7F3D0]/80">© 2026 አራዳ Digital Lottery</p>
    </div>
  );
}

async function SiteFooter() {
  const settings = await loadSiteSettings();
  return (
    <SiteFooterContent
      telegramUrl={settings.telegram_url}
      supportPhone={settings.support_phone}
    />
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="am"
      className={`${inter.variable} ${notoSansEthiopic.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#EBF1EE] text-[#111827]">
        <Suspense
          fallback={
            <ContactBar
              telegramUrl={siteConfig.telegramUrl}
              supportPhone={siteConfig.supportPhone}
            />
          }
        >
          <SiteContactBar />
        </Suspense>
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="bg-[#064E3B] text-[#D1FAE5]">
          <Suspense
            fallback={
              <SiteFooterContent
                telegramUrl={siteConfig.telegramUrl}
                supportPhone={siteConfig.supportPhone}
              />
            }
          >
            <SiteFooter />
          </Suspense>
        </footer>
      </body>
    </html>
  );
}
