"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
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
  const receiptPreviewUrl = useRef<string | null>(null);
  const activeMethod = paymentMethods[paymentMethod];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    function prefillFromUser(user: User | null) {
      if (!user) return;
      const fullName =
        user.user_metadata.full_name ?? user.user_metadata.name;
      const phone = user.user_metadata.phone ?? user.phone;
      if (typeof fullName === "string" && fullName.trim()) {
        setFullName((current) => current || fullName.trim());
      }
      if (typeof phone === "string" && phone.trim()) {
        setPhoneNumber((current) => current || phone.trim());
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      prefillFromUser(session?.user ?? null);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error("Could not read the signed-in customer profile.", {
          message: error.message,
        });
        return;
      }
      prefillFromUser(data.session?.user ?? null);
    }).catch((error: unknown) => {
      console.error("Could not read the signed-in customer profile.", {
        message: error instanceof Error ? error.message : "Unknown error",
      });
    });

    return () => subscription.unsubscribe();
  }, []);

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
    if (file.size > MAX_RECEIPT_SIZE) {
      input.value = "";
      setReceiptFile(null);
      setReceiptPreview(null);
      setOrderError("Receipt image must be 5 MB or smaller.");
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    receiptPreviewUrl.current = previewUrl;
    setReceiptFile(file);
    setReceiptPreview(previewUrl);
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

    if (!fullName.trim() || !phoneNumber.trim() || !reference.trim()) {
      setOrderError("Enter your name, phone number, and transaction reference.");
      return;
    }
    if (receiptFile && receiptFile.size > MAX_RECEIPT_SIZE) {
      setOrderError("Receipt image must be 5 MB or smaller.");
      return;
    }

    setSubmitting(true);
    setOrderError("");

    let uploadedReceiptPath: string | null = null;
    let receiptUrl: string | null = null;
    if (receiptFile) {
      const extension =
        receiptFile.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "image";
      uploadedReceiptPath = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("receipts")
        .upload(uploadedReceiptPath, receiptFile, {
          cacheControl: "3600",
          contentType: receiptFile.type,
          upsert: false,
        });

      if (uploadError) {
        console.error("Could not upload payment receipt.", {
          code: uploadError.name,
        });
        setOrderError(`Receipt upload failed: ${uploadError.message}`);
        setSubmitting(false);
        return;
      }
      receiptUrl = supabase.storage
        .from("receipts")
        .getPublicUrl(uploadedReceiptPath).data.publicUrl;
    }

    async function cleanUpReceipt() {
      if (!uploadedReceiptPath) return "";
      const { error } = await supabase.storage
        .from("receipts")
        .remove([uploadedReceiptPath]);
      if (!error) return "";
      console.error("Could not clean up an uploaded payment receipt.", {
        code: error.name,
      });
      return " The uploaded receipt could not be removed; contact support.";
    }

    let orderId: DatabaseId | null = null;
    let orderRef = "";
    for (let attempt = 0; attempt < 3; attempt += 1) {
      orderRef = generateOrderReference();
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

      if (
        error &&
        isOrderReferenceViolation(error)
      ) {
        continue;
      }

      if (error && isTransactionReferenceViolation(error)) {
        const cleanupNote = await cleanUpReceipt();
        setOrderError(
          `This transaction reference has already been submitted.${cleanupNote}`,
        );
        setSubmitting(false);
        return;
      }

      const cleanupNote = await cleanUpReceipt();
      setOrderError(
        `${error?.message ?? "The order could not be created. Please try again."}${cleanupNote}`,
      );
      setSubmitting(false);
      return;
    }

    if (orderId === null) {
      const cleanupNote = await cleanUpReceipt();
      setOrderError(
        `Could not generate a unique order reference. Try again.${cleanupNote}`,
      );
      setSubmitting(false);
      return;
    }

    const createdOrderId = orderId;
    const ticketRows = selectedTickets.map((ticketNumber) => ({
      order_id: createdOrderId,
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
      const { error: cleanupError } = await supabase
        .from("orders")
        .delete()
        .eq("id", createdOrderId);
      const receiptCleanupNote = await cleanUpReceipt();

      if (cleanupError) {
        console.error("Could not clean up an order without tickets.", {
          orderRef,
          code: cleanupError.code,
        });
        setOrderError(
          `${friendlyError} The incomplete order could not be removed; contact support with reference ${orderRef}.${receiptCleanupNote}`,
        );
      } else {
        setOrderError(`${friendlyError}${receiptCleanupNote}`);
      }
      setSubmitting(false);
      return;
    }

    router.push(
      `/my-tickets?orderSent=1&phone=${encodeURIComponent(phoneNumber.trim())}&count=${selectedTickets.length}`,
    );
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
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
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
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(event) => setPhoneNumber(event.target.value)}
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
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    required
                    className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 transition hover:border-teal-300 hover:text-teal-700">
                  <span>Receipt Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Receipt Upload (optional)"
                    className="sr-only"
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
                Optional image upload, maximum 5 MB.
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
                </div>
              )}
              {orderError && (
                <p role="alert" className="text-sm text-red-600">
                  {orderError}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="min-h-12 w-full rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:opacity-60"
              >
                {submitting ? "Processing..." : "Complete Purchase"}
              </button>
            </form>
        </div>
      </section>
    </div>
  );
}
