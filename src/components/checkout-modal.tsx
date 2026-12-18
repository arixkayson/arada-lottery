"use client";

import Image from "next/image";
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
  onClose: () => void;
};

const paymentMethods: Record<
  PaymentMethod,
  {
    label: string;
    logo: string;
    destinationLabel: string;
    destination: string;
  }
> = {
  telebirr: {
    label: "Telebirr",
    logo: "/logos/Telebirr.png",
    destinationLabel: "Phone / Merchant Number",
    destination: siteConfig.telebirrAccountInfo,
  },
  cbe: {
    label: "CBE",
    logo: "/logos/cbe-logo.png",
    destinationLabel: "Account Number",
    destination: siteConfig.cbeAccountInfo,
  },
};

function CloseIcon() {
  return (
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
        strokeWidth="1.8"
      />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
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
  onClose,
}: CheckoutModalProps) {
  const router = useRouter();
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("telebirr");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [reference, setReference] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [orderError, setOrderError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);
  const activeMethod = paymentMethods[paymentMethod];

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
      setReceiptFile(null);
      return;
    }
    if (!getReceiptMimeType(file)) {
      input.value = "";
      setReceiptFile(null);
      setOrderError(
        "Choose a JPEG, PNG, WebP, HEIC, HEIF, AVIF, GIF, BMP, or TIFF receipt image.",
      );
      return;
    }
    setReceiptFile(file);
    input.value = "";
  }

  function removeReceipt() {
    setReceiptFile(null);
    setOrderError("");
    if (receiptInputRef.current) receiptInputRef.current.value = "";
  }

  async function copyDestination() {
    setCopied(false);
    setCopyError("");

    try {
      await navigator.clipboard.writeText(activeMethod.destination);
      setCopied(true);
    } catch {
      setCopyError("Copy is unavailable. Please copy the number manually.");
    }
  }

  async function confirmPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current) return;
    if (!fullName.trim() || !phoneNumber.trim() || !reference.trim()) {
      setOrderError("Enter your name, phone number, and transaction reference.");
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4">
      <section
        aria-labelledby="checkout-heading"
        aria-modal="true"
        className="max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-gray-50 shadow-2xl sm:rounded-3xl"
        role="dialog"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-4 sm:px-6">
          <div>
            <h2
              id="checkout-heading"
              className="text-lg font-bold text-gray-900"
            >
              Secure Checkout
            </h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Choose a payment method and enter your receipt details.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close checkout"
            onClick={onClose}
            disabled={submitting}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="space-y-5 p-4 sm:p-6">
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-gray-500">
                    Selected tickets ({selectedTickets.length})
                  </p>
                  <div className="mt-2 flex max-h-16 flex-wrap gap-1.5 overflow-y-auto">
                    {selectedTickets.map((ticket) => (
                      <span
                        key={ticket}
                        className="rounded-md bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800"
                      >
                        {ticket}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-gray-500">Total</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">
                    {totalAmount.toLocaleString()} ETB
                  </p>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-2.5 text-sm font-semibold text-gray-800">
                Payment method
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {(Object.keys(paymentMethods) as PaymentMethod[]).map(
                  (method) => {
                    const option = paymentMethods[method];
                    const isActive = paymentMethod === method;

                    return (
                      <button
                        key={method}
                        type="button"
                        aria-pressed={isActive}
                        disabled={submitting}
                        onClick={() => {
                          setPaymentMethod(method);
                          setCopied(false);
                          setCopyError("");
                        }}
                        className={`flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                          isActive
                            ? "border-teal-500 bg-teal-50 text-teal-800 ring-2 ring-teal-100"
                            : "border-gray-200 bg-white text-gray-700 hover:border-teal-300"
                        }`}
                      >
                        <Image
                          src={option.logo}
                          alt=""
                          width={28}
                          height={28}
                          className="size-7 rounded-md object-contain"
                        />
                        {option.label}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-teal-500 bg-white p-4 ring-2 ring-teal-100">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-xl bg-gray-50">
                  <Image
                    src={activeMethod.logo}
                    alt={`${activeMethod.label} logo`}
                    width={28}
                    height={28}
                    className="size-7 rounded-md object-contain"
                  />
                </span>
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {activeMethod.label}
                  </p>
                  <p className="text-xs text-gray-500">Payment account</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <div>
                  <p className="text-xs text-gray-500">Account Name</p>
                  <p className="mt-0.5 text-sm font-semibold text-gray-900">
                    Legesse Dessalegn
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">
                    {activeMethod.destinationLabel}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <p className="break-all font-mono text-base font-bold tracking-wide text-gray-900">
                      {activeMethod.destination}
                    </p>
                    <button
                      type="button"
                      onClick={copyDestination}
                      className="min-h-9 shrink-0 rounded-lg border border-teal-200 px-3 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
                    >
                      {copied ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
              </div>
              {copyError && (
                <p role="status" className="mt-2 text-xs text-red-600">
                  {copyError}
                </p>
              )}
            </div>

            <form onSubmit={confirmPayment} className="space-y-3.5">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Full Name
                </span>
                <input
                  type="text"
                  name="payer_full_name"
                  autoComplete="off"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  disabled={submitting}
                  required
                  className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Phone Number
                </span>
                <input
                  type="tel"
                  name="payer_phone"
                  autoComplete="off"
                  value={phoneNumber}
                  onChange={(event) => setPhoneNumber(event.target.value)}
                  disabled={submitting}
                  required
                  className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Transaction Reference / Receipt ID
                </span>
                <input
                  type="text"
                  name="transaction_reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  disabled={submitting}
                  required
                  className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </label>
              <div className="mt-2 rounded-2xl border border-dashed border-teal-300 bg-teal-50/70 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800">
                      Payment receipt <span className="font-normal text-gray-500">(optional)</span>
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-600">
                      JPG, PNG, WebP, HEIC, HEIF, and other image formats · up to 20 MB
                    </p>
                  </div>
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
                    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium text-gray-700 sm:max-w-44">
                        {receiptFile.name}
                        <span className="ml-1 text-xs font-normal text-gray-500">
                          ({(receiptFile.size / (1024 * 1024)).toFixed(1)} MB)
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        disabled={submitting}
                        className="min-h-10 rounded-lg border border-teal-700 bg-white px-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-100 active:bg-teal-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={removeReceipt}
                        disabled={submitting}
                        className="min-h-10 rounded-lg px-2 text-sm font-semibold text-gray-600 transition hover:bg-white hover:text-gray-900 active:bg-gray-100 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => receiptInputRef.current?.click()}
                      disabled={submitting}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-4 py-2.5 text-sm font-bold text-teal-800 shadow-sm transition hover:bg-teal-100 hover:shadow active:scale-[0.98] active:bg-teal-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50"
                    >
                      <UploadIcon />
                      Upload Receipt
                    </button>
                  )}
                </div>
              </div>
              {uploadingReceipt && (
                <p role="status" aria-live="polite" className="text-sm text-teal-700">
                  Uploading...
                </p>
              )}
              {orderError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
                >
                  {orderError}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                aria-live="polite"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60"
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
                {uploadingReceipt
                  ? "Uploading..."
                  : submitting
                    ? "Processing..."
                    : "Complete Purchase"}
              </button>
            </form>
        </div>
      </section>
    </div>
  );
}
