export const RECEIPT_MAX_SIZE = 20 * 1024 * 1024;

const MIME_TYPES_BY_EXTENSION: Record<string, string> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  heic: "image/heic",
  "heic-sequence": "image/heic-sequence",
  heif: "image/heif",
  "heif-sequence": "image/heif-sequence",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  tif: "image/tiff",
  tiff: "image/tiff",
  webp: "image/webp",
};

const EXTENSIONS_BY_MIME_TYPE: Record<string, string> = {
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heic-sequence": "heic",
  "image/heif": "heif",
  "image/heif-sequence": "heif",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/tiff": "tif",
  "image/webp": "webp",
};

const MIME_TYPE_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-ms-bmp": "image/bmp",
  "image/x-png": "image/png",
  "image/x-tiff": "image/tiff",
};

export const RECEIPT_MIME_TYPES = Array.from(
  new Set(Object.values(MIME_TYPES_BY_EXTENSION)),
);

export function getReceiptMimeType(file: { type: string; name: string }) {
  const fileType = file.type.toLowerCase().split(";")[0].trim();
  if (MIME_TYPE_ALIASES[fileType]) return MIME_TYPE_ALIASES[fileType];
  if (EXTENSIONS_BY_MIME_TYPE[fileType]) return fileType;
  if (fileType.startsWith("image/") || (fileType && fileType !== "application/octet-stream")) {
    return null;
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_TYPES_BY_EXTENSION[extension] ?? null;
}

export function getReceiptExtension(mimeType: string) {
  return EXTENSIONS_BY_MIME_TYPE[mimeType] ?? null;
}
