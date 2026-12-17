import { randomUUID } from "node:crypto";
import { isSameOriginRequest } from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";
import { getReceiptExtension, getReceiptMimeType, RECEIPT_MAX_SIZE } from "@/lib/receipt-file";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  ensureReceiptBucket,
  RECEIPT_BUCKET,
  RECEIPT_UPLOAD_TTL_SECONDS,
  signReceiptUpload,
} from "@/lib/receipt-storage";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid receipt request." }, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonNoStore({ error: "Invalid receipt request." }, 400);
  }

  const body = parsed as {
    contentType?: unknown;
    fileName?: unknown;
    size?: unknown;
  };
  if (
    typeof body.contentType !== "string" ||
    typeof body.fileName !== "string" ||
    typeof body.size !== "number" ||
    !Number.isSafeInteger(body.size) ||
    body.size < 1 ||
    body.size > RECEIPT_MAX_SIZE
  ) {
    return jsonNoStore(
      { error: "Choose an image smaller than 20 MB." },
      400,
    );
  }

  const contentType = getReceiptMimeType({
    type: body.contentType,
    name: body.fileName,
  });
  const extension = contentType ? getReceiptExtension(contentType) : null;
  if (!contentType || !extension) {
    return jsonNoStore(
      {
        error:
          "Unsupported receipt image format. Choose a JPEG, PNG, WebP, HEIC, HEIF, AVIF, GIF, BMP, or TIFF image.",
      },
      415,
    );
  }

  try {
    const supabase = createSupabaseAdminClient();
    await ensureReceiptBucket(supabase);
    const path = `${randomUUID()}.${extension}`;
    const { data, error } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .createSignedUploadUrl(path, { upsert: false });
    if (error) throw error;

    const expiresAt =
      Math.floor(Date.now() / 1000) + RECEIPT_UPLOAD_TTL_SECONDS;
    const claim = { path, contentType, size: body.size, expiresAt };
    return jsonNoStore(
      {
        ...claim,
        signature: signReceiptUpload(claim),
        token: data.token,
      },
      201,
    );
  } catch (error) {
    console.error("Could not prepare receipt upload.", error);
    return jsonNoStore(
      {
        error:
          "Receipt upload is unavailable right now. Try again or remove the optional receipt.",
      },
      503,
    );
  }
}
