"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { siteConfig } from "@/config/site";
import { supabase } from "../../lib/supabase";
import type { DatabaseId } from "../../lib/database.types";

type PaymentMethod = "telebirr" | "cbe";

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

function generateOrderReference() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const randomBytes = crypto.getRandomValues(new Uint8Array(6));
  const suffix = Array.from(
    randomBytes,
    (byte) => alphabet[byte % alphabet.length],
  ).join("");
  return `ARD-${suffix}`;
}

function isUniqueViolation(error: { code?: string }) {
  return error.code === "23505";
}

function getErrorDetails(error: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}) {
  return `${error.code ?? ""} ${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`;
}

function isTransactionReferenceViolation(error: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}) {
  return (
    isUniqueViolation(error) &&
    /unique_transaction_ref|transaction_ref/i.test(getErrorDetails(error))
  );
}

function isOrderReferenceViolation(error: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}) {
  return (
    isUniqueViolation(error) &&
    /order_ref/i.test(getErrorDetails(error)) &&
    !/transaction_ref/i.test(getErrorDetails(error))
  );
}

const MAX_RECEIPT_SIZE = 5 * 1024 * 1024;

async function compressReceiptImage(file: File) {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = new window.Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(
          new Error(
            "This image could not be opened. Choose a JPEG or PNG receipt.",
          ),
        );
      image.src = imageUrl;
    });

    const largestDimension = Math.max(image.naturalWidth, image.naturalHeight);
    if (!largestDimension) {
      throw new Error("This image has invalid dimensions.");
    }

    for (const maxDimension of [1920, 1440, 1080, 810, 608]) {
      const scale = Math.min(1, maxDimension / largestDimension);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Could not prepare this receipt image.");
      }

      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.82, 0.68, 0.54]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (!blob) {
          throw new Error("Could not compress this receipt image.");
        }
        if (blob.size <= MAX_RECEIPT_SIZE) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
          return new File([blob], `${baseName}.jpg`, {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
        }
      }
    }

    throw new Error(
      "This image is still too large after compression. Choose a smaller image or remove it to continue without a receipt.",
    );
  } finally {
    URL.revokeObjectURL(imageUrl);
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
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [orderError, setOrderError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const receiptPreviewUrl = useRef<string | null>(null);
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

  useEffect(
    () => () => {
      if (receiptPreviewUrl.current) {
        URL.revokeObjectURL(receiptPreviewUrl.current);
      }
    },
    [],
  );

  function handleReceiptChange(file: File | undefined, input: HTMLInputElement) {
    setOrderError("");
    if (receiptPreviewUrl.current) {
      URL.revokeObjectURL(receiptPreviewUrl.current);
      receiptPreviewUrl.current = null;
    }

    if (!file) {
      setReceiptFile(null);
      setReceiptPreview(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      input.value = "";
      setReceiptFile(null);
      setReceiptPreview(null);
      setOrderError("Upload an image file for your payment receipt.");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    receiptPreviewUrl.current = previewUrl;
    setReceiptFile(file);
    setReceiptPreview(previewUrl);
    input.value = "";
  }

  function removeReceipt() {
    if (receiptPreviewUrl.current) {
      URL.revokeObjectURL(receiptPreviewUrl.current);
      receiptPreviewUrl.current = null;
    }
    setReceiptFile(null);
    setReceiptPreview(null);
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

    let uploadedReceiptPath: string | null = null;
    let receiptUploaded = false;
    let receiptUrl: string | null = null;

    async function cleanUpReceipt() {
      if (!uploadedReceiptPath || !receiptUploaded) return "";
      try {
        const { error } = await supabase.storage
          .from("receipts")
          .remove([uploadedReceiptPath]);
        if (!error) {
          receiptUploaded = false;
          return "";
        }
        console.error("Could not clean up an uploaded payment receipt.", {
          code: error.name,
        });
      } catch (error) {
        console.error("Could not clean up an uploaded payment receipt.", {
          message:
            error instanceof Error ? error.message : "Unknown storage error",
        });
      }
      return " The uploaded receipt could not be removed; contact support.";
    }

    let orderId: DatabaseId | null = null;
    let orderRef = "";
    let orderSubmissionStarted = false;
    try {
      if (receiptFile) {
        setUploadingReceipt(true);
        let compressedReceipt: File;
        try {
          compressedReceipt = await compressReceiptImage(receiptFile);
        } catch (error) {
          throw new Error(
            `Could not prepare the receipt: ${error instanceof Error ? error.message : "unsupported image"}`,
          );
        }

        uploadedReceiptPath = `${Date.now()}-${crypto.randomUUID()}.jpg`;
        try {
          const { error: uploadError } = await supabase.storage
            .from("receipts")
            .upload(uploadedReceiptPath, compressedReceipt, {
              cacheControl: "3600",
              contentType: compressedReceipt.type,
              upsert: false,
            });
          if (uploadError) throw uploadError;
        } catch (error) {
          throw new Error(
            `Receipt upload failed: ${error instanceof Error ? error.message : "storage request failed"}. Try again or remove the optional receipt and complete purchase without it.`,
          );
        }
        receiptUploaded = true;
        receiptUrl = supabase.storage
          .from("receipts")
          .getPublicUrl(uploadedReceiptPath).data.publicUrl;
        setUploadingReceipt(false);
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        orderRef = generateOrderReference();
        orderSubmissionStarted = true;
        const { data, error } = await supabase
          .from("orders")
          .insert({
            order_ref: orderRef,
            lottery_id: lotteryId,
            customer_name: fullName.trim(),
            customer_phone: phoneNumber.trim(),
            payment_method: paymentMethod,
            transaction_ref: reference.trim(),
            receipt_url: receiptUrl,
            total_amount: totalAmount,
            agent_code: null,
            status: "pending",
          })
          .select("id")
          .single();

        if (!error && data) {
          orderId = data.id;
          break;
        }

        if (error && isOrderReferenceViolation(error)) continue;

        if (error && isTransactionReferenceViolation(error)) {
          const cleanupNote = await cleanUpReceipt();
          setOrderError(
            `This transaction reference has already been submitted.${cleanupNote}`,
          );
          return;
        }

        const cleanupNote = await cleanUpReceipt();
        setOrderError(
          `${error?.message ?? "The order could not be created. Please try again."}${cleanupNote}`,
        );
        return;
      }

      if (orderId === null) {
        const cleanupNote = await cleanUpReceipt();
        setOrderError(
          `Could not generate a unique order reference. Try again.${cleanupNote}`,
        );
        return;
      }

      const ticketRows = selectedTickets.map((ticketNumber) => ({
        order_id: orderId,
        lottery_id: lotteryId,
        ticket_number: ticketNumber,
        customer_phone: phoneNumber.trim(),
        status: "pending",
      }));
      const { error: ticketsError } = await supabase
        .from("tickets")
        .insert(ticketRows);

      if (ticketsError) {
        const duplicateTicket = isUniqueViolation(ticketsError);
        const friendlyError = duplicateTicket
          ? "One of those ticket numbers was just taken. Choose another available number and refresh the ticket grid."
          : "Could not save the selected tickets. Please try again.";
        let cleanupNote = "";
        try {
          const { error: cleanupError } = await supabase
            .from("orders")
            .delete()
            .eq("id", orderId);
          if (cleanupError) {
            console.error("Could not clean up an order without tickets.", {
              orderRef,
              code: cleanupError.code,
            });
            cleanupNote = ` The incomplete order could not be removed; contact support with reference ${orderRef}.`;
          }
        } catch (error) {
          console.error("Could not clean up an order without tickets.", {
            orderRef,
            message:
              error instanceof Error ? error.message : "Unknown database error",
          });
          cleanupNote = ` The incomplete order could not be removed; contact support with reference ${orderRef}.`;
        }
        const receiptCleanupNote = await cleanUpReceipt();
        setOrderError(`${friendlyError}${cleanupNote}${receiptCleanupNote}`);
        return;
      }

      router.push(
        `/my-tickets?orderSent=1&phone=${encodeURIComponent(phoneNumber.trim())}&count=${selectedTickets.length}`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The request could not be completed.";
      console.error("Could not complete customer checkout.", { message });
      const cleanupNote = orderSubmissionStarted ? "" : await cleanUpReceipt();
      const receiptFailure =
        message.startsWith("Receipt upload failed") ||
        message.startsWith("Could not prepare the receipt");
      setOrderError(
        receiptFailure
          ? `${message}${cleanupNote}`
          : `Could not confirm your purchase: ${message}. Check My Tickets before retrying in case the order was submitted.${cleanupNote}`,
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
              <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <label className="min-w-0">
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
                <label className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:border-teal-300 hover:text-teal-700">
                  <span>Receipt Upload</span>
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Receipt Upload (optional)"
                    className="sr-only"
                    disabled={submitting}
                    onChange={(event) =>
                      handleReceiptChange(
                        event.currentTarget.files?.[0],
                        event.currentTarget,
                      )
                    }
                  />
                </label>
              </div>
              <p className="text-xs text-gray-500">
                Optional image upload. Large photos are resized and compressed before upload.
              </p>
              {receiptFile && receiptPreview && (
                <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptPreview}
                    alt="Payment receipt preview"
                    className="size-14 rounded-lg object-cover"
                  />
                  <p className="min-w-0 truncate text-xs text-gray-600">
                    {receiptFile.name}
                  </p>
                  <button
                    type="button"
                    onClick={removeReceipt}
                    disabled={submitting}
                    className="shrink-0 text-xs font-semibold text-teal-700 hover:text-teal-900 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              )}
              {uploadingReceipt && (
                <p role="status" aria-live="polite" className="text-sm text-teal-700">
                  Uploading...
                </p>
              )}
              {orderError && (
                <p role="alert" className="text-sm text-red-600">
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
