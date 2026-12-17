import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  RECEIPT_MAX_SIZE,
  RECEIPT_MIME_TYPES,
} from "@/lib/receipt-file";

export const RECEIPT_BUCKET = "receipts";
export const RECEIPT_UPLOAD_TTL_SECONDS = 2 * 60 * 60;

export type ReceiptUploadClaim = {
  path: string;
  contentType: string;
  size: number;
  expiresAt: number;
  signature: string;
};

function getSigningKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
  return key;
}

function getSignaturePayload(
  claim: Omit<ReceiptUploadClaim, "signature">,
) {
  return [
    claim.path,
    claim.contentType,
    String(claim.size),
    String(claim.expiresAt),
  ].join("\n");
}

export function signReceiptUpload(
  claim: Omit<ReceiptUploadClaim, "signature">,
) {
  return createHmac("sha256", getSigningKey())
    .update(getSignaturePayload(claim))
    .digest("hex");
}

export function verifyReceiptUploadClaim(claim: ReceiptUploadClaim) {
  if (
    !/^[a-f0-9]{64}$/i.test(claim.signature) ||
    claim.expiresAt <= Math.floor(Date.now() / 1000)
  ) {
    return false;
  }

  const expected = Buffer.from(signReceiptUpload(claim), "hex");
  const actual = Buffer.from(claim.signature, "hex");
  return (
    actual.length === expected.length && timingSafeEqual(actual, expected)
  );
}

export async function ensureReceiptBucket(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
) {
  const { data: currentBucket, error: bucketError } =
    await supabase.storage.getBucket(RECEIPT_BUCKET);
  let bucket = currentBucket;

  if (bucketError && bucketError.statusCode !== "404") {
    throw bucketError;
  }

  if (bucketError) {
    const { error: createError } = await supabase.storage.createBucket(
      RECEIPT_BUCKET,
      {
        public: true,
        fileSizeLimit: RECEIPT_MAX_SIZE,
        allowedMimeTypes: RECEIPT_MIME_TYPES,
      },
    );
    if (createError) {
      const { data: concurrentlyCreatedBucket, error: verifyError } =
        await supabase.storage.getBucket(RECEIPT_BUCKET);
      if (verifyError) throw createError;
      bucket = concurrentlyCreatedBucket;
    } else {
      return;
    }
  }

  if (!bucket) throw new Error("Could not verify the receipts bucket.");
  const hasAllowedMimeTypes =
    bucket.allowed_mime_types?.length === RECEIPT_MIME_TYPES.length &&
    RECEIPT_MIME_TYPES.every((mimeType) =>
      bucket.allowed_mime_types?.includes(mimeType),
    );
  if (
    bucket.public &&
    bucket.file_size_limit === RECEIPT_MAX_SIZE &&
    hasAllowedMimeTypes
  ) {
    return;
  }

  const { error: updateError } = await supabase.storage.updateBucket(
    RECEIPT_BUCKET,
    {
      public: true,
      fileSizeLimit: RECEIPT_MAX_SIZE,
      allowedMimeTypes: RECEIPT_MIME_TYPES,
    },
  );
  if (updateError) throw updateError;
}
