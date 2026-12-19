import { randomBytes } from "node:crypto";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import {
  getReceiptExtension,
  getReceiptMimeType,
  RECEIPT_MAX_SIZE,
} from "@/lib/receipt-file";
import {
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from "@/lib/phone-auth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  RECEIPT_BUCKET,
  type ReceiptUploadClaim,
  verifyReceiptUploadClaim,
} from "@/lib/receipt-storage";
import type { DatabaseId } from "../../../../lib/database.types";

const MAX_REQUEST_SIZE = 1024 * 1024;
const ORDER_REFERENCE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

type UniqueError = {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
};

function isDatabaseId(value: string): DatabaseId | null {
  if (/^\d+$/.test(value)) {
    const numericId = Number(value);
    return Number.isSafeInteger(numericId) ? numericId : null;
  }
  return value.trim().length > 0 && value.length <= 128 ? value : null;
}

function isUniqueViolation(error: UniqueError) {
  return error.code === "23505";
}

function getErrorDetails(error: UniqueError) {
  return `${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`;
}

function isOrderReferenceViolation(error: UniqueError) {
  return (
    isUniqueViolation(error) &&
    /order_ref/i.test(getErrorDetails(error)) &&
    !/transaction_ref/i.test(getErrorDetails(error))
  );
}

function isTransactionReferenceViolation(error: UniqueError) {
  return (
    isUniqueViolation(error) &&
    /transaction_ref/i.test(getErrorDetails(error))
  );
}

function generateOrderReference() {
  const bytes = randomBytes(6);
  const suffix = Array.from(
    bytes,
    (byte) => ORDER_REFERENCE_ALPHABET[byte % ORDER_REFERENCE_ALPHABET.length],
  ).join("");
  return `ARD-${suffix}`;
}

// Default per-order cap when a lottery does not define max_tickets_per_order.
const DEFAULT_MAX_TICKETS_PER_ORDER = 10;

// Clear, customer-facing reason why a lottery cannot accept orders right now.
function lotteryUnavailableMessage(status: string) {
  switch (status.toLowerCase()) {
    case "draft":
      return "ይህ ዕጣ ገና አልተከፈተም። (This lottery is not open yet.)";
    case "paused":
      return "ይህ ዕጣ ለጊዜው ተቋርጧል። (This lottery is paused and cannot accept orders.)";
    case "sold_out":
      return "ይህ ዕጣ በሙሉ ተሽጧል። (This lottery is sold out.)";
    case "completed":
      return "ይህ ዕጣ ተጠናቋል። (This lottery is completed.)";
    default:
      return "ይህ ዕጣ ተዘግቷል። (This lottery is closed and cannot accept orders.)";
  }
}

function isReceiptUploadClaim(value: unknown): value is ReceiptUploadClaim {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const claim = value as Partial<ReceiptUploadClaim>;
  if (
    typeof claim.path !== "string" ||
    typeof claim.contentType !== "string" ||
    typeof claim.size !== "number" ||
    !Number.isSafeInteger(claim.size) ||
    claim.size < 1 ||
    claim.size > RECEIPT_MAX_SIZE ||
    typeof claim.expiresAt !== "number" ||
    !Number.isSafeInteger(claim.expiresAt) ||
    typeof claim.signature !== "string"
  ) {
    return false;
  }

  const extension = claim.path.split(".").pop() ?? "";
  return (
    /^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(claim.path) &&
    getReceiptMimeType({ type: claim.contentType, name: claim.path }) ===
      claim.contentType &&
    getReceiptExtension(claim.contentType) === extension &&
    verifyReceiptUploadClaim(claim as ReceiptUploadClaim)
  );
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  const contentLength = request.headers.get("content-length");
  if (
    contentLength &&
    Number.isFinite(Number(contentLength)) &&
    Number(contentLength) > MAX_REQUEST_SIZE
  ) {
    return jsonNoStore({ error: "The checkout request is too large." }, 413);
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid checkout request." }, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonNoStore({ error: "Invalid checkout request." }, 400);
  }

  const body = parsed as {
    fullName?: unknown;
    phoneNumber?: unknown;
    transactionRef?: unknown;
    paymentMethod?: unknown;
    lotteryId?: unknown;
    selectedTickets?: unknown;
    receipt?: unknown;
  };
  if (
    typeof body.fullName !== "string" ||
    !body.fullName.trim() ||
    body.fullName.trim().length > 120 ||
    typeof body.phoneNumber !== "string" ||
    !body.phoneNumber.trim() ||
    body.phoneNumber.trim().length > 40 ||
    typeof body.transactionRef !== "string" ||
    !body.transactionRef.trim() ||
    body.transactionRef.trim().length > 120 ||
    (body.paymentMethod !== "telebirr" && body.paymentMethod !== "cbe") ||
    typeof body.lotteryId !== "string" ||
    !Array.isArray(body.selectedTickets) ||
    body.selectedTickets.length === 0 ||
    !body.selectedTickets.every(
      (ticket): ticket is string =>
        typeof ticket === "string" && ticket.length > 0,
    )
  ) {
    return jsonNoStore({ error: "Enter valid checkout details." }, 400);
  }

  const selectedTickets = body.selectedTickets.map((ticket) => ticket.trim());
  if (
    selectedTickets.some((ticket) => !/^\d+$/.test(ticket)) ||
    new Set(selectedTickets).size !== selectedTickets.length
  ) {
    return jsonNoStore(
      { error: "Selected tickets must be unique valid ticket numbers." },
      400,
    );
  }

  const lotteryId = isDatabaseId(body.lotteryId);
  if (lotteryId === null) {
    return jsonNoStore({ error: "Invalid lottery." }, 400);
  }
  const customerPhone = normalizeEthiopianPhone(body.phoneNumber.trim());
  if (!isValidEthiopianPhone(customerPhone)) {
    return jsonNoStore(
      { error: "Enter a valid Ethiopian mobile number." },
      400,
    );
  }

  let receiptClaim: ReceiptUploadClaim | null = null;
  if (body.receipt !== null && body.receipt !== undefined) {
    if (!isReceiptUploadClaim(body.receipt)) {
      return jsonNoStore(
        {
          error:
            "The receipt upload expired or is invalid. Upload it again or remove the optional receipt.",
        },
        400,
      );
    }
    receiptClaim = body.receipt;
  }

  let orderSubmissionStarted = false;
  let cleanUpReceipt: () => Promise<string> = async () => "";
  try {
    const supabase = createSupabaseAdminClient();
    let receiptUploaded = false;
    let orderId: DatabaseId | null = null;
    let orderRef = "";

    cleanUpReceipt = async () => {
      if (!receiptClaim || !receiptUploaded) return "";
      try {
        const { error } = await supabase.storage
          .from(RECEIPT_BUCKET)
          .remove([receiptClaim.path]);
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
    };

    if (receiptClaim) {
      const { data: receiptInfo, error: receiptError } = await supabase.storage
        .from(RECEIPT_BUCKET)
        .info(receiptClaim.path);
      if (receiptError) {
        return jsonNoStore(
          {
            error:
              "Receipt upload could not be verified. Upload it again or remove the optional receipt.",
          },
          400,
        );
      }
      receiptUploaded = true;
      if (
        receiptInfo.size !== receiptClaim.size ||
        receiptInfo.contentType !== receiptClaim.contentType
      ) {
        const cleanupNote = await cleanUpReceipt();
        return jsonNoStore(
          {
            error: `The uploaded receipt does not match the selected image.${cleanupNote}`,
          },
          400,
        );
      }
    }

    const { data: lottery, error: lotteryError } = await supabase
      .from("lotteries")
      .select(
        "id, ticket_price, total_tickets, status, is_archived, max_tickets_per_order",
      )
      .eq("id", lotteryId)
      .maybeSingle();

    if (lotteryError) throw lotteryError;
    if (!lottery) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        { error: `Lottery not found.${cleanupNote}` },
        404,
      );
    }
    if (lottery.is_archived) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `ይህ ዕጣ ከአሁን በኋላ አይገኝም። (This lottery is no longer available.)${cleanupNote}`,
        },
        409,
      );
    }
    if (lottery.status.toLowerCase() !== "open") {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `${lotteryUnavailableMessage(lottery.status)}${cleanupNote}`,
        },
        409,
      );
    }
    if (selectedTickets.length > lottery.total_tickets) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        { error: `Invalid selected tickets.${cleanupNote}` },
        400,
      );
    }

    const maxTicketsPerOrder =
      lottery.max_tickets_per_order ?? DEFAULT_MAX_TICKETS_PER_ORDER;
    if (selectedTickets.length > maxTicketsPerOrder) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `በአንድ ግዢ ቢበዛ ${maxTicketsPerOrder} ቲኬት መግዛት ይችላሉ። (You can purchase a maximum of ${maxTicketsPerOrder} tickets per order.)${cleanupNote}`,
        },
        400,
      );
    }

    const validatedTickets: string[] = [];
    for (const ticket of selectedTickets) {
      const ticketNumber = Number(ticket);
      if (
        !Number.isSafeInteger(ticketNumber) ||
        ticketNumber < 1 ||
        ticketNumber > lottery.total_tickets
      ) {
        const cleanupNote = await cleanUpReceipt();
        return jsonNoStore(
          { error: `Selected tickets are invalid.${cleanupNote}` },
          400,
        );
      }
      validatedTickets.push(String(ticketNumber));
    }

    const { data: existingTickets, error: ticketLookupError } = await supabase
      .from("tickets")
      .select("ticket_number")
      .eq("lottery_id", lottery.id)
      .in("ticket_number", validatedTickets)
      .neq("status", "rejected");
    if (ticketLookupError) throw ticketLookupError;
    if (existingTickets?.length) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `One of those ticket numbers was just taken. Refresh the ticket grid and choose another.${cleanupNote}`,
        },
        409,
      );
    }

    const totalAmount = lottery.ticket_price * selectedTickets.length;
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new Error("The lottery ticket price is invalid.");
    }

    const receiptUrl = receiptClaim
      ? supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(receiptClaim.path)
          .data.publicUrl
      : null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      orderRef = generateOrderReference();
      orderSubmissionStarted = true;
      const { data, error } = await supabase
        .from("orders")
        .insert({
          order_ref: orderRef,
          lottery_id: lottery.id,
          customer_name: body.fullName.trim(),
          customer_phone: customerPhone,
          payment_method: body.paymentMethod,
          transaction_ref: body.transactionRef.trim(),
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
        return jsonNoStore(
          {
            error: `This transaction reference has already been submitted.${cleanupNote}`,
          },
          409,
        );
      }

      console.error("Could not create customer order.", {
        orderRef,
        message: error?.message,
      });
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `Could not create your order. Please try again.${cleanupNote}`,
        },
        500,
      );
    }

    if (orderId === null) {
      const cleanupNote = await cleanUpReceipt();
      return jsonNoStore(
        {
          error: `Could not generate a unique order reference. Try again.${cleanupNote}`,
        },
        500,
      );
    }

    const ticketRows = validatedTickets.map((ticketNumber) => ({
      order_id: orderId,
      lottery_id: lottery.id,
      ticket_number: ticketNumber,
      customer_phone: customerPhone,
      status: "pending",
    }));
    const { error: ticketsError } = await supabase
      .from("tickets")
      .insert(ticketRows);

    if (ticketsError) {
      const duplicateTicket = isUniqueViolation(ticketsError);
      let cleanupNote = "";
      const { error: orderCleanupError } = await supabase
        .from("orders")
        .delete()
        .eq("id", orderId);
      if (orderCleanupError) {
        console.error("Could not clean up an order without tickets.", {
          orderRef,
          message: orderCleanupError.message,
        });
        cleanupNote = ` The incomplete order could not be removed; contact support with reference ${orderRef}.`;
      }
      const receiptCleanupNote = await cleanUpReceipt();
      console.error("Could not save tickets for customer order.", {
        orderRef,
        message: ticketsError.message,
      });
      return jsonNoStore(
        {
          error: `${
            duplicateTicket
              ? "This ticket was just reserved by someone else. Please pick another ticket."
              : "Could not save the selected tickets. Please try again."
          }${cleanupNote}${receiptCleanupNote}`,
        },
        duplicateTicket ? 409 : 500,
      );
    }

    return jsonNoStore({ ok: true, orderRef }, 201);
  } catch (error) {
    console.error("Could not complete customer checkout.", error);
    const cleanupNote = orderSubmissionStarted
      ? ""
      : await cleanUpReceipt();
    return jsonNoStore(
      {
        error: `Could not confirm your purchase. Check My Tickets before retrying.${cleanupNote}`,
      },
      500,
    );
  }
}
