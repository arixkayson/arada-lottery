import { randomBytes, randomUUID } from "node:crypto";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { DatabaseId } from "../../../../lib/database.types";

const RECEIPT_BUCKET = "receipts";
const MAX_RECEIPT_SIZE = 4 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_RECEIPT_SIZE + 64 * 1024;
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

function formatTicketNumber(number: number, prefix: string) {
  const cleanPrefix = prefix.trim() || "R1";
  const separator = cleanPrefix.endsWith("-") ? "" : "-";
  return `${cleanPrefix}${separator}${String(number).padStart(3, "0")}`;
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

async function ensurePublicReceiptBucket(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
) {
  const { data: existingBucket, error: bucketError } =
    await supabase.storage.getBucket(RECEIPT_BUCKET);

  if (bucketError && bucketError.statusCode !== "404") {
    throw bucketError;
  }

  if (bucketError) {
    const { error: createError } = await supabase.storage.createBucket(
      RECEIPT_BUCKET,
      {
        public: true,
        fileSizeLimit: MAX_RECEIPT_SIZE,
        allowedMimeTypes: ["image/jpeg"],
      },
    );
    if (!createError) return;

    const { data: createdBucket, error: verifyError } =
      await supabase.storage.getBucket(RECEIPT_BUCKET);
    if (verifyError) throw createError;
    if (createdBucket.public) return;
  } else if (existingBucket.public) {
    return;
  }

  const { error: updateError } = await supabase.storage.updateBucket(
    RECEIPT_BUCKET,
    { public: true },
  );
  if (updateError) throw updateError;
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
    return jsonNoStore(
      { error: "The checkout request is too large. Try a smaller receipt." },
      413,
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonNoStore({ error: "Invalid checkout request." }, 400);
  }

  const fullName = formData.get("fullName");
  const phoneNumber = formData.get("phoneNumber");
  const transactionRef = formData.get("transactionRef");
  const paymentMethod = formData.get("paymentMethod");
  const lotteryIdValue = formData.get("lotteryId");
  const selectedTicketsValue = formData.get("selectedTickets");
  const receiptValue = formData.get("receipt");

  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    fullName.trim().length > 120 ||
    typeof phoneNumber !== "string" ||
    !phoneNumber.trim() ||
    phoneNumber.trim().length > 40 ||
    typeof transactionRef !== "string" ||
    !transactionRef.trim() ||
    transactionRef.trim().length > 120 ||
    (paymentMethod !== "telebirr" && paymentMethod !== "cbe") ||
    typeof lotteryIdValue !== "string" ||
    typeof selectedTicketsValue !== "string"
  ) {
    return jsonNoStore({ error: "Enter valid checkout details." }, 400);
  }

  const lotteryId = isDatabaseId(lotteryIdValue);
  if (lotteryId === null) {
    return jsonNoStore({ error: "Invalid lottery." }, 400);
  }

  let selectedTickets: unknown;
  try {
    selectedTickets = JSON.parse(selectedTicketsValue);
  } catch {
    return jsonNoStore({ error: "Invalid selected tickets." }, 400);
  }
  if (
    !Array.isArray(selectedTickets) ||
    selectedTickets.length === 0 ||
    !selectedTickets.every(
      (ticket): ticket is string =>
        typeof ticket === "string" && ticket.length > 0,
    ) ||
    new Set(selectedTickets).size !== selectedTickets.length
  ) {
    return jsonNoStore({ error: "Select valid, unique tickets." }, 400);
  }

  let receiptFile: File | null = null;
  if (receiptValue !== null) {
    if (typeof receiptValue === "string" || !(receiptValue instanceof File)) {
      return jsonNoStore({ error: "Invalid receipt image." }, 400);
    }
    if (
      receiptValue.type !== "image/jpeg" ||
      receiptValue.size === 0 ||
      receiptValue.size > MAX_RECEIPT_SIZE
    ) {
      return jsonNoStore(
        {
          error:
            "Receipt upload failed: choose a JPEG image smaller than 4 MB, or remove the optional receipt.",
        },
        400,
      );
    }
    const signature = new Uint8Array(
      await receiptValue.slice(0, 3).arrayBuffer(),
    );
    if (
      signature[0] !== 0xff ||
      signature[1] !== 0xd8 ||
      signature[2] !== 0xff
    ) {
      return jsonNoStore(
        {
          error:
            "Receipt upload failed: the image is not a valid JPEG. Try another image or remove the optional receipt.",
        },
        400,
      );
    }
    receiptFile = receiptValue;
  }

  let orderSubmissionStarted = false;
  let cleanUpReceipt: () => Promise<string> = async () => "";
  try {
    const supabase = createSupabaseAdminClient();
    let receiptPath: string | null = null;
    let receiptUploaded = false;
    let orderId: DatabaseId | null = null;
    let orderRef = "";

    cleanUpReceipt = async () => {
      if (!receiptPath || !receiptUploaded) return "";
      try {
        const { error } = await supabase.storage
          .from(RECEIPT_BUCKET)
          .remove([receiptPath]);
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

    const { data: lottery, error: lotteryError } = await supabase
      .from("lotteries")
      .select("id, ticket_price, total_tickets, prefix, status")
      .eq("id", lotteryId)
      .maybeSingle();

    if (lotteryError) throw lotteryError;
    if (!lottery) {
      return jsonNoStore({ error: "Lottery not found." }, 404);
    }
    if (!["open", "active"].includes(lottery.status.toLowerCase())) {
      return jsonNoStore(
        { error: "This lottery is closed and cannot accept orders." },
        409,
      );
    }
    if (selectedTickets.length > lottery.total_tickets) {
      return jsonNoStore({ error: "Invalid selected tickets." }, 400);
    }

    const cleanPrefix = lottery.prefix.trim() || "R1";
    const ticketPrefix = `${cleanPrefix}${cleanPrefix.endsWith("-") ? "" : "-"}`;
    for (const ticket of selectedTickets) {
      const ticketSuffix = ticket.slice(ticketPrefix.length);
      const ticketNumber = Number(ticketSuffix);
      if (
        !ticket.startsWith(ticketPrefix) ||
        !/^\d+$/.test(ticketSuffix) ||
        !Number.isSafeInteger(ticketNumber) ||
        ticketNumber < 1 ||
        ticketNumber > lottery.total_tickets ||
        formatTicketNumber(ticketNumber, lottery.prefix) !== ticket
      ) {
        return jsonNoStore({ error: "Selected tickets are invalid." }, 400);
      }
    }

    const { data: existingTickets, error: ticketLookupError } = await supabase
      .from("tickets")
      .select("ticket_number")
      .eq("lottery_id", lottery.id)
      .in("ticket_number", selectedTickets)
      .neq("status", "rejected");
    if (ticketLookupError) throw ticketLookupError;
    if (existingTickets?.length) {
      return jsonNoStore(
        {
          error:
            "One of those ticket numbers was just taken. Refresh the ticket grid and choose another.",
        },
        409,
      );
    }

    const totalAmount = lottery.ticket_price * selectedTickets.length;
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new Error("The lottery ticket price is invalid.");
    }

    if (receiptFile) {
      try {
        await ensurePublicReceiptBucket(supabase);
      } catch (error) {
        console.error("Could not prepare receipt storage.", error);
        return jsonNoStore(
          {
            error:
              "Receipt upload failed because receipt storage is unavailable. Try again or remove the optional receipt.",
          },
          503,
        );
      }

      receiptPath = `${Date.now()}-${randomUUID()}.jpg`;
      receiptUploaded = true;
      const { error: uploadError } = await supabase.storage
        .from(RECEIPT_BUCKET)
        .upload(receiptPath, receiptFile, {
          cacheControl: "3600",
          contentType: "image/jpeg",
          upsert: false,
        });
      if (uploadError) {
        console.error("Could not upload customer receipt.", {
          code: uploadError.name,
          message: uploadError.message,
        });
        const cleanupNote = await cleanUpReceipt();
        return jsonNoStore(
          {
            error: `Receipt upload failed: ${uploadError.message}. Try again or remove the optional receipt.${cleanupNote}`,
          },
          502,
        );
      }
    }

    const receiptUrl = receiptPath
      ? supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(receiptPath).data
          .publicUrl
      : null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      orderRef = generateOrderReference();
      orderSubmissionStarted = true;
      const { data, error } = await supabase
        .from("orders")
        .insert({
          order_ref: orderRef,
          lottery_id: lottery.id,
          customer_name: fullName.trim(),
          customer_phone: phoneNumber.trim(),
          payment_method: paymentMethod,
          transaction_ref: transactionRef.trim(),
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

    const ticketRows = selectedTickets.map((ticketNumber) => ({
      order_id: orderId,
      lottery_id: lottery.id,
      ticket_number: ticketNumber,
      customer_phone: phoneNumber.trim(),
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
              ? "One of those ticket numbers was just taken. Refresh the ticket grid and choose another."
              : "Could not save the selected tickets. Please try again."
          }${cleanupNote}${receiptCleanupNote}`,
        },
        duplicateTicket ? 409 : 500,
      );
    }

    return jsonNoStore({ ok: true }, 201);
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
