"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { siteConfig } from "@/config/site";
import {
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from "@/lib/phone-auth";
import { saveRecentPhone } from "@/lib/recent-phones";
import { saveDevicePhone } from "@/lib/saved-phones";
import { combineDrawDateTime } from "@/lib/lottery-display";
import {
  getReceiptMimeType,
  RECEIPT_MAX_SIZE,
} from "@/lib/receipt-file";
import { supabase } from "../../lib/supabase";
import type { DatabaseId } from "../../lib/database.types";

type PaymentMethod = "telebirr" | "cbe";

class CheckoutValidationError extends Error {}

type CheckoutModalProps = {
  selectedTickets: string[];
  totalAmount: number;
  lotteryId: DatabaseId;
  lotteryTitle?: string;
  drawDate?: string;
  drawTime?: string;
  onClose: () => void;
};

const paymentMethods: Record<
  PaymentMethod,
  {
    title: string;
    subtitle: string;
    logo: string;
    accountName: string;
    destination: string;
  }
> = {
  telebirr: {
    title: "ቴሌብር (Telebirr)",
    subtitle: "Account: Legesse Dessalegn",
    logo: "/logos/Telebirr.png",
    accountName: "Legesse Dessalegn",
    destination: siteConfig.telebirrAccountInfo,
  },
  cbe: {
    title: "CBE (የኢትዮጵያ ንግድ ባንክ)",
    subtitle: "Account: Legesse Dessalegn",
    logo: "/logos/cbe-logo.png",
    accountName: "Legesse Dessalegn",
    destination: siteConfig.cbeAccountInfo,
  },
};

function ArrowLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m15 18-6-6 6-6M9 12h12"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function TicketIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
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

function UserIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5 text-[#6B7280]"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5 19.5a7 7 0 0 1 14 0"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5 text-[#6B7280]"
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
  );
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-3.5 text-white"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m5 12 4.2 4.2L19 6.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.4"
      />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-7 text-[#0B6B46]"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="M12 15V4m0 0L8 8m4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function daysUntilDrawAmharic(drawDate?: string, drawTime?: string) {
  const source = combineDrawDateTime(drawDate ?? "", drawTime);
  if (!source) return null;
  const time = new Date(source).getTime();
  if (Number.isNaN(time)) return null;
  const diff = time - Date.now();
  if (diff <= 0) return "ዕጣው ተዘግቷል";
  if (diff < 86_400_000) {
    const hours = Math.floor(diff / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    return `${hours} ሰዓት ${minutes} ደቂቃ ቀረው`;
  }
  return `${Math.ceil(diff / 86_400_000)} ቀን ቀረው`;
}

async function prepareReceiptImage(file: File) {
  const contentType = getReceiptMimeType(file);
  if (!contentType) {
    throw new Error(
      "Choose a JPEG, PNG, WebP, HEIC, HEIF, AVIF, GIF, BMP, or TIFF image.",
    );
  }
  if (!file.size) throw new Error("The selected receipt image is empty.");

  const originalFile = new File([file], file.name || "receipt", {
    type: contentType,
    lastModified: file.lastModified,
  });
  let imageUrl: string | null = null;
  try {
    const objectUrl = URL.createObjectURL(file);
    imageUrl = objectUrl;
    const image = new window.Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Image decoding is unavailable."));
      image.src = objectUrl;
    });

    const largestDimension = Math.max(image.naturalWidth, image.naturalHeight);
    if (!largestDimension) throw new Error("The image has invalid dimensions.");

    for (const maxDimension of [1920, 1440, 1080, 810, 608]) {
      const scale = Math.min(1, maxDimension / largestDimension);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas compression is unavailable.");

      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.82, 0.68, 0.54]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (!blob) throw new Error("Canvas compression is unavailable.");
        if (blob.size <= RECEIPT_MAX_SIZE) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
          return {
            file: new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            }),
            contentType: "image/jpeg",
          };
        }
      }
    }

    if (originalFile.size <= RECEIPT_MAX_SIZE) {
      return { file: originalFile, contentType };
    }
    throw new Error("Compressed image exceeds the 20 MB upload limit.");
  } catch (error) {
    if (originalFile.size <= RECEIPT_MAX_SIZE) {
      console.warn("Could not compress receipt image; using original file.", {
        message:
          error instanceof Error ? error.message : "Image processing failed",
      });
      return { file: originalFile, contentType };
    }
    throw new Error(
      "This image could not be compressed by your browser and exceeds 20 MB. Choose a smaller image or try a JPEG or PNG.",
    );
  } finally {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }
}

export default function CheckoutModal({
  selectedTickets,
  totalAmount,
  lotteryId,
  lotteryTitle,
  drawDate,
  drawTime,
  onClose,
}: CheckoutModalProps) {
  const router = useRouter();
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("telebirr");
  const [copiedMethod, setCopiedMethod] = useState<PaymentMethod | null>(null);
  const [copyError, setCopyError] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [reference, setReference] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [orderError, setOrderError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [stepError, setStepError] = useState("");
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(
    null,
  );
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const receiptPreviewRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const urgencyBadge = daysUntilDrawAmharic(drawDate, drawTime);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPaymentInstructions() {
      try {
        const response = await fetch("/api/site-settings", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = (await response.json()) as {
          settings?: { payment_instructions?: string };
        };
        const instructions = data.settings?.payment_instructions;
        if (typeof instructions === "string" && instructions.trim()) {
          setPaymentInstructions(instructions.trim());
        }
      } catch {
        // Ignore — the static guidance below always renders.
      }
    }

    void loadPaymentInstructions();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => {
      if (receiptPreviewRef.current) {
        URL.revokeObjectURL(receiptPreviewRef.current);
      }
    };
  }, []);

  function updateReceiptPreview(file: File | null) {
    if (receiptPreviewRef.current) {
      URL.revokeObjectURL(receiptPreviewRef.current);
      receiptPreviewRef.current = null;
    }
    const url = file ? URL.createObjectURL(file) : null;
    receiptPreviewRef.current = url;
    setReceiptPreviewUrl(url);
  }

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submittingRef.current) onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  function handleReceiptChange(file: File | undefined, input: HTMLInputElement) {
    setOrderError("");

    if (!file) {
      updateReceiptPreview(null);
      setReceiptFile(null);
      return;
    }
    if (!getReceiptMimeType(file)) {
      input.value = "";
      updateReceiptPreview(null);
      setReceiptFile(null);
      setOrderError(
        "Choose a JPEG, PNG, WebP, HEIC, HEIF, AVIF, GIF, BMP, or TIFF receipt image.",
      );
      return;
    }
    updateReceiptPreview(file);
    setReceiptFile(file);
    input.value = "";
  }

  function removeReceipt() {
    updateReceiptPreview(null);
    setReceiptFile(null);
    setOrderError("");
    if (receiptInputRef.current) receiptInputRef.current.value = "";
  }

  async function copyDestination(method: PaymentMethod) {
    setCopiedMethod(null);
    setCopyError("");
    setPaymentMethod(method);

    try {
      await navigator.clipboard.writeText(paymentMethods[method].destination);
      setCopiedMethod(method);
    } catch {
      setCopyError("Copy is unavailable. Please copy the number manually.");
    }
  }

  function goToPaymentStep() {
    setStepError("");
    if (!fullName.trim()) {
      setStepError("እባክዎ ሙሉ ስምዎን ያስገቡ። (Enter your full name.)");
      return;
    }
    const normalized = normalizeEthiopianPhone(phoneNumber.trim());
    if (!isValidEthiopianPhone(normalized)) {
      setStepError(
        "እባክዎ ትክክለኛ የኢትዮጵያ ስልክ ቁጥር ያስገቡ። (Enter a valid Ethiopian phone number, e.g. 0911223344.)",
      );
      return;
    }
    setStep(2);
  }

  async function confirmPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current) return;
    if (!fullName.trim() || !phoneNumber.trim() || !reference.trim()) {
      setOrderError(
        "እባክዎ ሙሉ ስም፣ ስልክ ቁጥር እና የግብይት መለያ ቁጥር (Transaction Reference) ያስገቡ።",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setOrderError("");
    try {
      let receiptClaim: {
        path: string;
        contentType: string;
        size: number;
        expiresAt: number;
        signature: string;
      } | null = null;

      if (receiptFile) {
        setUploadingReceipt(true);
        let preparedReceipt: Awaited<ReturnType<typeof prepareReceiptImage>>;
        try {
          preparedReceipt = await prepareReceiptImage(receiptFile);
        } catch (error) {
          throw new Error(
            `Could not prepare the receipt: ${error instanceof Error ? error.message : "unsupported image"}`,
          );
        }

        const signedResponse = await fetch("/api/checkout/receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contentType: preparedReceipt.contentType,
            fileName: preparedReceipt.file.name,
            size: preparedReceipt.file.size,
          }),
        });
        const signedResult = (await signedResponse.json()) as {
          path?: string;
          token?: string;
          contentType?: string;
          size?: number;
          expiresAt?: number;
          signature?: string;
          error?: string;
        };
        if (
          !signedResponse.ok ||
          !signedResult.path ||
          !signedResult.token ||
          !signedResult.contentType ||
          !signedResult.signature ||
          typeof signedResult.expiresAt !== "number"
        ) {
          throw new Error(
            `Receipt upload failed: ${signedResult.error ?? "Could not prepare a secure upload."}`,
          );
        }

        const { error: uploadError } = await supabase.storage
          .from("receipts")
          .uploadToSignedUrl(
            signedResult.path,
            signedResult.token,
            preparedReceipt.file,
            {
              cacheControl: "3600",
              contentType: signedResult.contentType,
            },
          );
        if (uploadError) {
          throw new Error(
            `Receipt upload failed: ${uploadError.message}. Try again or remove the optional receipt.`,
          );
        }

        receiptClaim = {
          path: signedResult.path,
          contentType: signedResult.contentType,
          size: preparedReceipt.file.size,
          expiresAt: signedResult.expiresAt,
          signature: signedResult.signature,
        };
        setUploadingReceipt(false);
      }

      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim(),
          transactionRef: reference.trim(),
          paymentMethod,
          lotteryId: String(lotteryId),
          selectedTickets,
          receipt: receiptClaim,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        orderRef?: string;
      };
      if (!response.ok || !result.orderRef) {
        if (response.status >= 400 && response.status < 500 && result.error) {
          throw new CheckoutValidationError(result.error);
        }
        if (response.status === 409) {
          throw new CheckoutValidationError(
            "This ticket was just reserved by someone else. Please pick another ticket.",
          );
        }
        throw new Error(result.error ?? "Could not complete your purchase.");
      }

      const normalizedPhone = normalizeEthiopianPhone(phoneNumber.trim());
      if (isValidEthiopianPhone(normalizedPhone)) {
        try {
          window.localStorage.setItem(
            "pool_platform_last_phone",
            normalizedPhone,
          );
          saveDevicePhone(normalizedPhone);
          saveRecentPhone(normalizedPhone);
        } catch (error) {
          console.error("Could not save the checkout phone in local storage.", {
            message:
              error instanceof Error ? error.message : "Unknown storage error",
          });
        }
      }

      try {
        window.sessionStorage.setItem(
          "arada:checkout-phone",
          normalizedPhone || phoneNumber.trim(),
        );
        window.sessionStorage.setItem(
          "arada:checkout-order-ref",
          result.orderRef,
        );
      } catch (error) {
        console.error("Could not save the checkout phone for this session.", {
          message:
            error instanceof Error ? error.message : "Unknown storage error",
        });
      }
      window.dispatchEvent(new Event("arada:checkout-session-changed"));

      router.push(
        `/my-tickets?orderSent=1&count=${selectedTickets.length}`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The request could not be completed.";
      console.error("Could not complete customer checkout.", { message });
      const directFailure =
        error instanceof CheckoutValidationError ||
        message.startsWith("Receipt upload failed") ||
        message.startsWith("Could not prepare the receipt");
      setOrderError(
        directFailure
          ? message
          : `Could not confirm your purchase: ${message}. Check My Tickets before retrying in case the order was submitted.`,
      );
    } finally {
      setUploadingReceipt(false);
      setSubmitting(false);
      submittingRef.current = false;
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#EBF1EE]">
      <div
        aria-labelledby="checkout-heading"
        aria-modal="true"
        role="dialog"
        className="flex min-h-full flex-col"
      >
        <header className="sticky top-0 z-10 border-b border-[#064E3B]/10 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Back to ticket selection"
                onClick={onClose}
                disabled={submitting}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#064E3B]/15 bg-[#EBF1EE]/70 text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white disabled:opacity-50"
              >
                <ArrowLeftIcon />
              </button>
              <div className="leading-tight">
                <p className="text-lg font-extrabold tracking-tight text-[#064E3B]">
                  አራዳ
                </p>
                <p className="text-[11px] font-semibold text-[#6B7280]">
                  ዲጂታል ሎተሪ
                </p>
              </div>
            </div>

            <Link
              href="/my-tickets"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#064E3B]/15 bg-[#EBF1EE]/70 px-3.5 py-2 text-xs font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white sm:text-sm"
            >
              <TicketIcon />
              <span>የእኔ ቲኬቶች</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-2xl flex-1 space-y-2.5 px-3 py-3 pb-8 sm:space-y-4 sm:px-6 sm:py-5 sm:pb-12">
          <nav aria-label="Checkout progress" className="pt-1">
            <ol className="flex items-center gap-2 sm:gap-3">
              {(
                [
                  [1, "1. መረጃዎ", "Your Info"],
                  [2, "2. ክፍያ", "Payment"],
                ] as const
              ).map(([stepNumber, amharic, english], index) => {
                const isActive = step === stepNumber;
                const isDone = step > stepNumber;
                return (
                  <li key={stepNumber} className="flex flex-1 items-center gap-2 sm:gap-3">
                    <span
                      aria-current={isActive ? "step" : undefined}
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition sm:size-8 sm:text-sm ${
                        isActive
                          ? "bg-[#064E3B] text-[#FACC15] ring-2 ring-[#FACC15]/60"
                          : isDone
                            ? "bg-[#0B6B46] text-white"
                            : "bg-[#EBF1EE] text-[#6B7280] ring-1 ring-[#064E3B]/10"
                      }`}
                    >
                      {isDone ? "✓" : stepNumber}
                    </span>
                    <span
                      className={`text-xs font-extrabold sm:text-sm ${
                        isActive || isDone
                          ? "text-[#064E3B]"
                          : "text-[#6B7280]"
                      }`}
                    >
                      {amharic}
                      <span className="ml-1 hidden text-[10px] font-semibold text-[#6B7280] sm:inline">
                        {english}
                      </span>
                    </span>
                    {index === 0 && (
                      <span
                        aria-hidden="true"
                        className={`h-0.5 flex-1 rounded-full transition ${
                          isDone ? "bg-[#0B6B46]" : "bg-[#064E3B]/10"
                        }`}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <h1
            id="checkout-heading"
            className="text-xl font-extrabold tracking-tight text-[#111827] sm:text-3xl"
          >
            {step === 1 ? "የደንበኛ መረጃ" : "ክፍያ እና ማረጋገጫ"}
          </h1>

          {/* Order Summary Hero Card */}
          <section className="rounded-3xl bg-[#064E3B] p-3 text-white shadow-lg shadow-[#064E3B]/15 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-white ring-1 ring-white/15 sm:px-3 sm:text-sm">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[#FACC15]"
                />
                <span className="truncate">
                  {lotteryTitle || `ዕጣ #${lotteryId}`}
                </span>
              </span>
              {urgencyBadge && (
                <span className="inline-flex shrink-0 items-center rounded-full bg-[#DC2626] px-2.5 py-1 text-[11px] font-bold text-white sm:px-3 sm:text-xs">
                  {urgencyBadge}
                </span>
              )}
            </div>

            <div className="mt-3 sm:mt-5">
              <p className="text-xs font-semibold text-[#A7F3D0]">
                የተመረጡ ቁጥሮች:
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5 sm:mt-2.5 sm:gap-2">
                {selectedTickets.map((ticket) => (
                  <span
                    key={ticket}
                    className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-[#FACC15] px-2.5 font-mono text-xs font-extrabold text-[#064E3B] shadow-xs sm:h-10 sm:min-w-10 sm:px-3 sm:text-sm"
                  >
                    {ticket}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-end justify-between gap-3 border-t border-white/15 pt-2.5 sm:mt-5 sm:pt-4">
              <div>
                <p className="text-xs font-semibold text-[#A7F3D0]">
                  ጠቅላላ ክፍያ:
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-[#FACC15] sm:mt-1 sm:text-3xl">
                  {totalAmount.toLocaleString()} ብር
                </p>
              </div>
              <p className="text-xs font-semibold text-[#D1FAE5] sm:text-sm">
                ({selectedTickets.length}{" "}
                {selectedTickets.length === 1 ? "ቲኬት" : "ቲኬቶች"})
              </p>
            </div>
          </section>

          {step === 1 && (
            <>
              {/* Customer Info Card */}
              <section className="rounded-3xl bg-white p-3 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6">
                <h2 className="text-sm font-extrabold text-[#111827] sm:text-lg">
                  የደንበኛ መረጃ
                </h2>

                <div className="mt-2 space-y-1.5 sm:mt-4 sm:space-y-4">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-[#111827] sm:mb-1.5 sm:text-xs">
                      ሙሉ ስም
                    </span>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center">
                        <UserIcon />
                      </span>
                      <input
                        type="text"
                        name="payer_full_name"
                        autoComplete="off"
                        placeholder="ለምሳሌ: አበበ ከበደ"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        disabled={submitting}
                        required
                        className="h-10 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] pl-10 pr-3 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15 sm:h-12 sm:pl-11 sm:pr-4"
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-[#111827] sm:mb-1.5 sm:text-xs">
                      ስልክ ቁጥር
                    </span>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center">
                        <PhoneIcon />
                      </span>
                      <input
                        type="tel"
                        name="payer_phone"
                        autoComplete="off"
                        placeholder="ለምሳሌ: 0911223344"
                        value={phoneNumber}
                        onChange={(event) => setPhoneNumber(event.target.value)}
                        disabled={submitting}
                        required
                        className="h-10 w-full rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] pl-10 pr-3 text-sm font-medium text-[#111827] outline-none transition placeholder:text-[#6B7280]/70 focus:border-[#0B6B46] focus:bg-white focus:ring-2 focus:ring-[#0B6B46]/15 sm:h-12 sm:pl-11 sm:pr-4"
                      />
                    </div>
                  </label>
                </div>
              </section>

              {stepError && (
                <p
                  role="alert"
                  className="rounded-2xl border border-[#DC2626]/25 bg-red-50 px-4 py-3 text-sm font-semibold text-[#DC2626]"
                >
                  {stepError}
                </p>
              )}

              <button
                type="button"
                onClick={goToPaymentStep}
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#064E3B] px-5 py-3.5 text-base font-extrabold text-white shadow-md transition hover:bg-[#0B6B46] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B]"
              >
                <span>ቀጥል →</span>
              </button>
            </>
          )}

          {step === 2 && (
          <form onSubmit={confirmPayment} className="space-y-2.5 sm:space-y-4">
            <button
              type="button"
              onClick={() => {
                setStepError("");
                setStep(1);
              }}
              disabled={submitting}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#064E3B]/15 bg-white px-4 text-sm font-bold text-[#064E3B] transition hover:bg-[#064E3B] hover:text-white disabled:opacity-50"
            >
              ← ተመለስ
            </button>

            {/* Payment Method & Receipt Upload Card */}
            <section className="rounded-3xl bg-white p-3 shadow-sm ring-1 ring-[#064E3B]/10 sm:p-6">
              <h2 className="text-sm font-extrabold text-[#111827] sm:text-lg">
                የክፍያ አማራጭ
              </h2>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-3">
                {(Object.keys(paymentMethods) as PaymentMethod[]).map(
                  (method) => {
                    const option = paymentMethods[method];
                    const isActive = paymentMethod === method;
                    const isCopied = copiedMethod === method;

                    return (
                      <div
                        key={method}
                        onClick={() => {
                          if (submitting) return;
                          setPaymentMethod(method);
                          setCopyError("");
                        }}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isActive}
                        onKeyDown={(event) => {
                          if (
                            (event.key === "Enter" || event.key === " ") &&
                            !submitting
                          ) {
                            event.preventDefault();
                            setPaymentMethod(method);
                            setCopyError("");
                          }
                        }}
                                                className={`relative flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border-2 p-2 transition sm:p-3 ${
                          isActive
                            ? "border-[#0B6B46] bg-[#D1FAE5]/25 shadow-xs"
                            : "border-[#064E3B]/10 bg-[#F9FBFA] hover:border-[#0B6B46]/40"
                        }`}
                      >
                        {isActive && (
                          <span
                            aria-label="Selected"
                            className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-[#0B6B46] shadow-xs sm:top-2 sm:right-2 sm:size-5"
                          >
                            <CheckIcon />
                          </span>
                        )}

                        <div className="flex min-w-0 items-center gap-2 pr-4 sm:gap-2.5 sm:pr-6">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white p-1 ring-1 ring-black/5 sm:size-8 sm:rounded-lg sm:p-1">
                            <Image
                              src={option.logo}
                              alt={`${option.title} logo`}
                              width={24}
                              height={24}
                              className="size-5 object-contain sm:size-6"
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="line-clamp-2 text-[10px] leading-tight font-extrabold text-[#111827] sm:text-xs">
                              {option.title}
                            </p>
                            <p className="truncate text-[8px] leading-tight font-medium text-[#6B7280] sm:text-[10px]">
                              {option.accountName}
                            </p>
                          </div>
                        </div>

                        <div className="mt-1.5 flex min-w-0 flex-col items-stretch gap-1 border-t border-[#064E3B]/10 pt-1.5 sm:mt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:pt-2">
                          <p className="break-all font-mono text-[9px] leading-tight font-bold tracking-wide text-[#064E3B] sm:text-xs">
                            {option.destination}
                          </p>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={(event) => {
                              event.stopPropagation();
                              void copyDestination(method);
                            }}
                            className="min-h-6 shrink-0 rounded-lg border border-[#0B6B46]/30 bg-white px-1.5 py-0.5 text-[9px] leading-tight font-bold text-[#0B6B46] transition hover:bg-[#0B6B46] hover:text-white sm:min-h-0 sm:rounded-lg sm:px-2 sm:py-1 sm:text-[10px]"
                          >
                            {isCopied ? "ተቀድቷል ✓" : "ኮፒ አድርግ"}
                          </button>
                        </div>
                      </div>
                    );
                  },
                )}
              </div>

              {copyError && (
                <p role="status" className="mt-2.5 text-xs font-medium text-[#DC2626]">
                  {copyError}
                </p>
              )}

              {paymentInstructions && (
                <div className="mt-3 rounded-2xl border border-[#0B6B46]/20 bg-[#F4F7F5] px-3.5 py-3 sm:mt-4">
                  <p className="text-xs font-bold text-[#064E3B]">
                    የክፍያ መመሪያ (Payment instructions)
                  </p>
                  <p className="mt-1 text-xs leading-snug font-medium whitespace-pre-line text-[#374151]">
                    {paymentInstructions}
                  </p>
                </div>
              )}

              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs leading-snug font-medium text-amber-900 sm:mt-4">
                ከላይ ያለውን ስልክ ወይም የባንክ አካውንት ኮፒ አድርገው በራስዎ ቴሌብር/ባንክ ገንዘቡን ይላኩ፤ ከዚያም ደረሰኙን (Screenshot) ከታች ያስገቡ።
              </p>

              <div className="mt-3 sm:mt-4">
                                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-[#111827] sm:mb-1.5 sm:text-xs">
                    የግብይት ቁጥር (Transaction ID / Receipt No.)
                  </span>
                  <div className="relative">
                    <input
                      type="text"
                      name="transaction_reference"
                      placeholder="ለምሳሌ: FT26123... / 8A4B..."
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      disabled={submitting}
                      required
                      className="h-10 w-full rounded-xl border-2 border-emerald-600/30 bg-white px-3 font-mono text-sm font-medium text-[#111827] shadow-sm outline-none transition placeholder:font-sans placeholder:text-[#6B7280]/70 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/15 sm:h-12 sm:px-4"
                    />
                    <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
                      <svg
                        className="size-4 text-emerald-600/50"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    </div>
                  </div>
                </label>
              </div>

              <div className="mt-3 sm:mt-4">
                <p className="mb-2 text-xs font-bold text-[#111827]">
                  የክፍያ ስክሪንሾት (Screenshot){" "}
                  <span className="font-normal text-[#6B7280]">(Optional)</span>
                </p>
                                <p className="mb-2 inline-block rounded-md bg-red-50 px-2 py-1 text-[11px] leading-snug font-medium text-red-600">
                  * እባክዎን የክፍያ ደረሰኙን (Screenshot) እዚህ ያስገቡ (ግዴታ)
                </p>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*,.heic,.heif,.heic-sequence,.heif-sequence"
                  aria-label="Select an optional payment receipt image"
                  className="sr-only"
                  disabled={submitting}
                  onChange={(event) =>
                    handleReceiptChange(
                      event.currentTarget.files?.[0],
                      event.currentTarget,
                    )
                  }
                />

                {receiptFile ? (
                  <div className="flex flex-col gap-2.5 rounded-2xl border-2 border-dashed border-[#0B6B46]/40 bg-[#D1FAE5]/25 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      {receiptPreviewUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={receiptPreviewUrl}
                          alt="Payment receipt preview"
                          className="size-14 shrink-0 rounded-xl border border-[#064E3B]/15 bg-white object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#064E3B]">
                          {receiptFile.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {(receiptFile.size / (1024 * 1024)).toFixed(1)} MB
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        disabled={submitting}
                        className="min-h-10 rounded-xl border border-[#0B6B46] bg-white px-3.5 text-xs font-bold text-[#0B6B46] transition hover:bg-[#0B6B46] hover:text-white disabled:opacity-50"
                      >
                        ቀይር (Change)
                      </button>
                      <button
                        type="button"
                        onClick={removeReceipt}
                        disabled={submitting}
                        className="min-h-10 rounded-xl px-3 text-xs font-bold text-[#DC2626] transition hover:bg-red-50 disabled:opacity-50"
                      >
                        አጥፋ (Remove)
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => receiptInputRef.current?.click()}
                    disabled={submitting}
                    className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#0B6B46]/30 bg-[#F7FAF8] px-3 py-2.5 text-center transition hover:border-[#0B6B46] hover:bg-[#D1FAE5]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6B46] disabled:opacity-50 sm:px-4 sm:py-6"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-[#D1FAE5]/60 sm:size-12">
                      <UploadIcon />
                    </span>
                    <span className="mt-1.5 text-xs font-bold text-[#111827] sm:mt-3 sm:text-sm">
                      የክፍያ ደረሰኝ እዚህ ይጫኑ (Upload Screenshot)
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-[#6B7280] sm:mt-1 sm:text-xs">
                      PNG, JPG እስከ 5MB
                    </span>
                  </button>
                )}
              </div>
            </section>

            {uploadingReceipt && (
              <p
                role="status"
                aria-live="polite"
                className="text-center text-sm font-semibold text-[#0B6B46]"
              >
                ደረሰኙ እየተጫነ ነው... (Uploading...)
              </p>
            )}
            {orderError && (
              <p
                role="alert"
                className="rounded-2xl border border-[#DC2626]/25 bg-red-50 px-4 py-3 text-sm font-semibold text-[#DC2626]"
              >
                {orderError}
              </p>
            )}

            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between rounded-2xl border border-[#064E3B]/15 bg-[#F4F7F5] px-4 py-2.5">
                <span className="text-xs font-bold text-[#6B7280]">
                  ጠቅላላ ክፍያ:
                </span>
                <span className="text-base font-extrabold text-[#064E3B]">
                  {totalAmount.toLocaleString()} ብር
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                aria-live="polite"
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#FACC15] px-5 py-3.5 text-base font-extrabold text-[#064E3B] shadow-md transition hover:bg-[#EAB308] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#064E3B] disabled:cursor-wait disabled:opacity-60"
              >
                {submitting && (
                  <svg
                    aria-hidden="true"
                    className="size-4 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4Z"
                    />
                  </svg>
                )}
                <span>
                  {uploadingReceipt
                    ? "በመጫን ላይ... (Uploading...)"
                    : submitting
                      ? "በማስኬድ ላይ... (Processing...)"
                      : "ትዕዛዙን ጨርስ"}
                </span>
              </button>

              <p className="text-center text-xs leading-5 font-medium text-[#6B7280]">
                ትዕዛዝዎ እንደተላከ በአጭር ጊዜ ተረጋግጦ ቲኬትዎ አክቲቭ ይሆናል።
              </p>
            </div>
          </form>
          )}
        </main>
      </div>
    </div>
  );
}
