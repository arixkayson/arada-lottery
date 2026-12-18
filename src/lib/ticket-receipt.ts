import {
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from "@/lib/phone-auth";

export type TicketReceiptDetails = {
  lotteryName: string;
  ticketNumber: string;
  customerName: string;
  customerPhone?: string | null;
  orderRef: string;
  status?: string | null;
};

const LOGICAL_WIDTH = 1080;
const OUTER_PADDING = 44;
const CARD_X = OUTER_PADDING;
const CARD_Y = OUTER_PADDING;
const CARD_WIDTH = LOGICAL_WIDTH - OUTER_PADDING * 2;
const CARD_PADDING_X = 48;
const CONTENT_X = CARD_X + CARD_PADDING_X;
const CONTENT_WIDTH = CARD_WIDTH - CARD_PADDING_X * 2;
const COLUMN_GAP = 40;
const COLUMN_WIDTH = (CONTENT_WIDTH - COLUMN_GAP) / 2;

function sanitizeFilenameSegment(value: string | null | undefined) {
  return (value ?? "")
    .trim()
    .replace(/[^a-z0-9_-]+/gi, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildTicketReceiptFilename(
  orderRef: string | null | undefined,
  ticketNumber: string | null | undefined,
) {
  const safeOrderRef = sanitizeFilenameSegment(orderRef);
  const safeTicketNumber = sanitizeFilenameSegment(ticketNumber);

  if (safeOrderRef && safeTicketNumber) {
    return `ticket-${safeOrderRef}-${safeTicketNumber}.png`;
  }
  if (safeOrderRef) {
    return `ticket-${safeOrderRef}.png`;
  }
  if (safeTicketNumber) {
    return `ticket-${safeTicketNumber}.png`;
  }
  return "ticket-receipt.png";
}

export function formatReceiptPhone(phone: string | null | undefined) {
  const trimmed = (phone ?? "").trim();
  if (!trimmed) return "N/A";

  const normalized = normalizeEthiopianPhone(trimmed);
  return isValidEthiopianPhone(normalized) ? normalized : trimmed;
}

function formatReceiptStatus(status: string | null | undefined) {
  const normalized = (status ?? "").trim().toLowerCase();
  if (!normalized || ["active", "confirmed", "approved"].includes(normalized)) {
    return "ACTIVE / CONFIRMED";
  }
  return normalized.toUpperCase();
}

function getSansFontFamily() {
  if (typeof window !== "undefined" && document.body) {
    const bodyFont = window.getComputedStyle(document.body).fontFamily;
    if (bodyFont) {
      return `${bodyFont}, "Segoe UI", Arial, sans-serif`;
    }
  }
  return '"Segoe UI", Arial, sans-serif';
}

const MONO_FONT_FAMILY =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawTrophy(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
) {
  const scale = size / 64;
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fillStyle = "#f4c34e";
  context.strokeStyle = "#f4c34e";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(15, 8);
  context.lineTo(49, 8);
  context.lineTo(46, 31);
  context.quadraticCurveTo(43, 43, 32, 45);
  context.quadraticCurveTo(21, 43, 18, 31);
  context.closePath();
  context.fill();
  context.beginPath();
  context.arc(14, 20, 10, -Math.PI / 2, Math.PI / 2);
  context.stroke();
  context.beginPath();
  context.arc(50, 20, 10, Math.PI / 2, (Math.PI * 3) / 2);
  context.stroke();
  context.fillRect(28, 43, 8, 10);
  context.fillRect(21, 53, 22, 5);
  context.restore();
}

function breakLongWord(
  context: CanvasRenderingContext2D,
  word: string,
  maxWidth: number,
) {
  const chunks: string[] = [];
  let current = "";

  for (const char of word) {
    const candidate = `${current}${char}`;
    if (current && context.measureText(candidate).width > maxWidth) {
      chunks.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function truncateLineWithEllipsis(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const ellipsis = "…";
  let result = text.trimEnd();
  while (result.length > 0 && context.measureText(`${result}${ellipsis}`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result.trimEnd()}${ellipsis}`;
}

function wrapCanvasText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number,
) {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) return ["—"];

  const words = normalized.split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = "";
    }

    if (context.measureText(word).width <= maxWidth) {
      currentLine = word;
    } else {
      const broken = breakLongWord(context, word, maxWidth);
      lines.push(...broken.slice(0, -1));
      currentLine = broken[broken.length - 1] ?? "";
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  if (maxLines && lines.length > maxLines) {
    const visible = lines.slice(0, maxLines);
    visible[maxLines - 1] = truncateLineWithEllipsis(
      context,
      visible[maxLines - 1],
      maxWidth,
    );
    return visible;
  }

  return lines;
}

function fitFontSize(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  buildFont: (size: number) => string,
) {
  let size = maxSize;
  while (size > minSize) {
    context.font = buildFont(size);
    if (context.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  return minSize;
}

function renderTicketReceiptCanvas(
  details: TicketReceiptDetails,
  scale: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = LOGICAL_WIDTH * scale;
  canvas.height = 100 * scale;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Ticket image could not be created.");
  }

  const sansFont = getSansFontFamily();
  const lotteryName = details.lotteryName.trim() || "Digital Lottery";
  const ticketNumber = details.ticketNumber.trim() || "N/A";
  const customerName = details.customerName.trim() || "Customer";
  const customerPhone = formatReceiptPhone(details.customerPhone);
  const phoneMissing = customerPhone === "N/A";
  const orderRef = details.orderRef.trim() || "N/A";
  const statusLabel = formatReceiptStatus(details.status);

  // Measure wrapped text lines before computing final canvas height.
  context.font = `700 30px ${sansFont}`;
  const lotteryLines = wrapCanvasText(context, lotteryName, CONTENT_WIDTH, 3);

  const ticketFontSize = fitFontSize(
    context,
    ticketNumber,
    CONTENT_WIDTH - 52,
    56,
    28,
    (size) => `700 ${size}px ${MONO_FONT_FAMILY}`,
  );

  context.font = `700 20px ${sansFont}`;
  const customerLines = wrapCanvasText(context, customerName, COLUMN_WIDTH, 2);

  context.font = `700 20px ${MONO_FONT_FAMILY}`;
  const phoneLines = wrapCanvasText(context, customerPhone, COLUMN_WIDTH, 2);

  context.font = `700 19px ${MONO_FONT_FAMILY}`;
  const orderRefLines = wrapCanvasText(context, orderRef, COLUMN_WIDTH, 2);

  context.font = `700 19px ${sansFont}`;
  const statusLines = wrapCanvasText(context, statusLabel, COLUMN_WIDTH - 24, 2);

  const lotteryLineHeight = 38;
  const detailLineHeight = 28;

  const headerTop = CARD_Y + 38;
  const topDividerY = headerTop + 110;
  const lotteryLabelY = topDividerY + 42;
  const lotteryValueStartY = lotteryLabelY + 36;
  const ticketLabelY =
    lotteryValueStartY + (lotteryLines.length - 1) * lotteryLineHeight + 44;
  const ticketBoxY = ticketLabelY + 16;
  const ticketBoxHeight = 96;
  const middleDividerY = ticketBoxY + ticketBoxHeight + 34;

  const row1LabelY = middleDividerY + 40;
  const row1ValueStartY = row1LabelY + 30;
  const row1LineCount = Math.max(customerLines.length, phoneLines.length);

  const row2LabelY =
    row1ValueStartY + (row1LineCount - 1) * detailLineHeight + 44;
  const row2ValueStartY = row2LabelY + 30;
  const row2LineCount = Math.max(orderRefLines.length, statusLines.length);

  const footerDividerY =
    row2ValueStartY + (row2LineCount - 1) * detailLineHeight + 34;
  const footerTextY = footerDividerY + 36;
  const cardHeight = footerTextY + 34 - CARD_Y;
  const logicalHeight = CARD_Y + cardHeight + OUTER_PADDING;

  canvas.width = Math.round(LOGICAL_WIDTH * scale);
  canvas.height = Math.round(logicalHeight * scale);
  context.setTransform(scale, 0, 0, scale, 0, 0);

  // Soft mint background
  const background = context.createLinearGradient(0, 0, LOGICAL_WIDTH, logicalHeight);
  background.addColorStop(0, "#e7f5f2");
  background.addColorStop(1, "#f7faf9");
  context.fillStyle = background;
  context.fillRect(0, 0, LOGICAL_WIDTH, logicalHeight);

  // Main white receipt card with subtle border and shadow
  context.save();
  context.shadowColor = "rgba(15, 23, 42, 0.12)";
  context.shadowBlur = 28;
  context.shadowOffsetY = 10;
  roundedRect(context, CARD_X, CARD_Y, CARD_WIDTH, cardHeight, 28);
  context.fillStyle = "#ffffff";
  context.fill();
  context.restore();

  roundedRect(context, CARD_X, CARD_Y, CARD_WIDTH, cardHeight, 28);
  context.strokeStyle = "#e2e8f0";
  context.lineWidth = 1.5;
  context.stroke();

  // Header: Brand icon & name
  const iconSize = 76;
  const brandGradient = context.createLinearGradient(
    CONTENT_X,
    headerTop,
    CONTENT_X + iconSize,
    headerTop + iconSize,
  );
  brandGradient.addColorStop(0, "#0d9488");
  brandGradient.addColorStop(1, "#047857");
  roundedRect(context, CONTENT_X, headerTop, iconSize, iconSize, 20);
  context.fillStyle = brandGradient;
  context.fill();
  drawTrophy(context, CONTENT_X + 14, headerTop + 14, 48);

  context.textBaseline = "alphabetic";
  context.fillStyle = "#0f172a";
  context.font = `700 36px ${sansFont}`;
  context.fillText("አራዳ", CONTENT_X + 94, headerTop + 37);
  context.fillStyle = "#64748b";
  context.font = `700 14px ${sansFont}`;
  context.fillText("DIGITAL LOTTERY", CONTENT_X + 96, headerTop + 63);

  // Header: Confirmed ticket badge (auto-sized)
  const badgeText = "CONFIRMED TICKET";
  context.font = `700 14px ${sansFont}`;
  const badgeTextWidth = context.measureText(badgeText).width;
  const badgeWidth = Math.max(204, Math.ceil(badgeTextWidth + 44));
  const badgeHeight = 42;
  const badgeX = CONTENT_X + CONTENT_WIDTH - badgeWidth;
  const badgeY = headerTop + 17;

  roundedRect(context, badgeX, badgeY, badgeWidth, badgeHeight, 21);
  context.fillStyle = "#ecfdf5";
  context.fill();
  context.strokeStyle = "#a7f3d0";
  context.lineWidth = 1.5;
  context.stroke();

  context.fillStyle = "#047857";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(badgeText, badgeX + badgeWidth / 2, badgeY + badgeHeight / 2 + 1);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  // Top divider
  context.strokeStyle = "#e2e8f0";
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(CONTENT_X, topDividerY);
  context.lineTo(CONTENT_X + CONTENT_WIDTH, topDividerY);
  context.stroke();

  // Lottery Name
  context.fillStyle = "#64748b";
  context.font = `700 14px ${sansFont}`;
  context.fillText("LOTTERY NAME", CONTENT_X, lotteryLabelY);

  context.fillStyle = "#0f172a";
  context.font = `700 30px ${sansFont}`;
  lotteryLines.forEach((line, index) => {
    context.fillText(line, CONTENT_X, lotteryValueStartY + index * lotteryLineHeight);
  });

  // Ticket Number section
  context.fillStyle = "#64748b";
  context.font = `700 14px ${sansFont}`;
  context.fillText("TICKET NUMBER", CONTENT_X, ticketLabelY);

  roundedRect(context, CONTENT_X, ticketBoxY, CONTENT_WIDTH, ticketBoxHeight, 18);
  context.fillStyle = "#f0fdfa";
  context.fill();
  context.strokeStyle = "#99f6e4";
  context.lineWidth = 1.5;
  context.stroke();

  context.fillStyle = "#0f766e";
  context.font = `700 ${ticketFontSize}px ${MONO_FONT_FAMILY}`;
  context.textBaseline = "middle";
  context.fillText(ticketNumber, CONTENT_X + 26, ticketBoxY + ticketBoxHeight / 2 + 2);
  context.textBaseline = "alphabetic";

  // Middle divider
  context.strokeStyle = "#e2e8f0";
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(CONTENT_X, middleDividerY);
  context.lineTo(CONTENT_X + CONTENT_WIDTH, middleDividerY);
  context.stroke();

  const col1X = CONTENT_X;
  const col2X = CONTENT_X + COLUMN_WIDTH + COLUMN_GAP;

  // Row 1: Customer Name | Phone Number
  context.fillStyle = "#64748b";
  context.font = `700 14px ${sansFont}`;
  context.fillText("CUSTOMER NAME", col1X, row1LabelY);
  context.fillText("PHONE NUMBER", col2X, row1LabelY);

  context.fillStyle = "#0f172a";
  context.font = `700 20px ${sansFont}`;
  customerLines.forEach((line, index) => {
    context.fillText(line, col1X, row1ValueStartY + index * detailLineHeight);
  });

  context.fillStyle = phoneMissing ? "#64748b" : "#0f172a";
  context.font = phoneMissing
    ? `600 19px ${sansFont}`
    : `700 20px ${MONO_FONT_FAMILY}`;
  phoneLines.forEach((line, index) => {
    context.fillText(line, col2X, row1ValueStartY + index * detailLineHeight);
  });

  // Row 2: Order Reference | Status
  context.fillStyle = "#64748b";
  context.font = `700 14px ${sansFont}`;
  context.fillText("ORDER REFERENCE", col1X, row2LabelY);
  context.fillText("STATUS", col2X, row2LabelY);

  context.fillStyle = "#0f172a";
  context.font = `700 19px ${MONO_FONT_FAMILY}`;
  orderRefLines.forEach((line, index) => {
    context.fillText(line, col1X, row2ValueStartY + index * detailLineHeight);
  });

  // Green indicator dot for Status
  context.fillStyle = "#10b981";
  context.beginPath();
  context.arc(col2X + 6, row2ValueStartY - 6, 5.5, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#047857";
  context.font = `700 19px ${sansFont}`;
  statusLines.forEach((line, index) => {
    context.fillText(line, col2X + 20, row2ValueStartY + index * detailLineHeight);
  });

  // Footer divider & note
  context.strokeStyle = "#e2e8f0";
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(CONTENT_X, footerDividerY);
  context.lineTo(CONTENT_X + CONTENT_WIDTH, footerDividerY);
  context.stroke();

  context.fillStyle = "#64748b";
  context.font = `500 15px ${sansFont}`;
  context.fillText(
    "Keep this ticket receipt safe and check the official draw results.",
    CONTENT_X,
    footerTextY,
  );

  return canvas;
}

async function waitForFonts(timeoutMs = 400) {
  if (
    typeof document === "undefined" ||
    !("fonts" in document) ||
    document.fonts.status === "loaded"
  ) {
    return;
  }
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Fallback gracefully to system fonts if FontFaceSet readiness rejects.
  }
}

function waitForNextFrame() {
  return new Promise<void>((resolve) => {
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => resolve());
    } else {
      resolve();
    }
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Could not encode ticket receipt as PNG."));
          }
        },
        "image/png",
        1.0,
      );
      return;
    }

    try {
      const dataUrl = canvas.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1];
      if (!base64) {
        reject(new Error("Could not encode ticket receipt as PNG."));
        return;
      }
      const binary = window.atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      resolve(new Blob([bytes], { type: "image/png" }));
    } catch {
      reject(new Error("Could not encode ticket receipt as PNG."));
    }
  });
}

async function renderReceiptBlob(details: TicketReceiptDetails) {
  for (const scale of [3, 2]) {
    try {
      const canvas = renderTicketReceiptCanvas(details, scale);
      return await canvasToPngBlob(canvas);
    } catch (error) {
      if (scale === 2) throw error;
    }
  }
  throw new Error("Ticket image could not be created.");
}

export async function downloadTicketPng(details: TicketReceiptDetails) {
  await waitForFonts();
  await waitForNextFrame();

  const blob = await renderReceiptBlob(details);
  const filename = buildTicketReceiptFilename(
    details.orderRef,
    details.ticketNumber,
  );

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";

  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  }
}
