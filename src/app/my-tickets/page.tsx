"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { isValidEthiopianPhone } from "@/lib/phone-auth";
import {
  clearRecentPhones,
  normalizePhone,
  parseRecentPhonesSnapshot,
  RECENT_PHONES_CHANGED_EVENT,
  RECENT_PHONES_STORAGE_KEY,
  saveRecentPhone,
} from "@/lib/recent-phones";
import {
  normalizeAndDedupePhones,
  parseSavedPhonesSnapshot,
  SAVED_PHONES_CHANGED_EVENT,
  SAVED_PHONES_STORAGE_KEY,
  saveDevicePhone,
} from "@/lib/saved-phones";
import { supabase } from "../../../lib/supabase";
import type {
  OrderRow,
  TicketRow,
} from "../../../lib/database.types";

type PortalTab = "tickets" | "check";
type TicketFilter = "all" | "active" | "pending" | "rejected";
type PortalToast = {
  id: string;
  title: string;
  message: string;
};
type TicketCheckResult = {
  lotteryName: string;
  orderRef: string;
  status: string;
  tickets: string[];
  matchedBy: "ticket" | "reference";
};
const CHECKOUT_PHONE_SESSION_KEY = "arada:checkout-phone";
const CHECKOUT_ORDER_REF_SESSION_KEY = "arada:checkout-order-ref";
const CHECKOUT_SESSION_CHANGED_EVENT = "arada:checkout-session-changed";
const LAST_PHONE_STORAGE_KEY = "pool_platform_last_phone";
const CACHED_TICKETS_STORAGE_KEY = "pool_platform_cached_tickets";
const GUEST_STORAGE_CHANGED_EVENT = "arada:guest-storage-changed";

type PortalTicket = Pick<
  TicketRow,
  "id" | "order_id" | "lottery_id" | "ticket_number" | "customer_phone" | "status"
>;
type PortalOrder = Pick<
  OrderRow,
  | "id"
  | "order_ref"
  | "lottery_id"
  | "customer_name"
  | "customer_phone"
  | "payment_method"
  | "total_amount"
  | "status"
  | "created_at"
> & {
  rejection_reason: string | null;
  lottery_title: string;
  lottery_status: string;
  draw_date: string;
  tickets: PortalTicket[];
};

type CachedTicketsEntry = {
  phone: string;
  orders: PortalOrder[];
};

type CachedTicketsStore = {
  byPhone: Record<string, PortalOrder[]>;
};

function formatDrawDate(drawDate: string) {
  if (!drawDate) return "—";
  const parsedSource = /^\d{4}-\d{2}-\d{2}$/.test(drawDate)
    ? `${drawDate}T00:00:00`
    : drawDate;
  const date = new Date(parsedSource);
  return Number.isNaN(date.getTime())
    ? drawDate
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function mergeAndDeduplicateOrders(orderLists: PortalOrder[][]): PortalOrder[] {
  const ordersById = new Map<string, PortalOrder>();
  const seenTicketIds = new Set<string>();

  for (const list of orderLists) {
    for (const order of list) {
      const orderKey = String(order.id);
      const existing = ordersById.get(orderKey);
      const uniqueTickets: PortalTicket[] = existing ? [...existing.tickets] : [];

      for (const ticket of order.tickets ?? []) {
        const ticketKey = String(ticket.id);
        if (seenTicketIds.has(ticketKey)) continue;
        seenTicketIds.add(ticketKey);
        uniqueTickets.push(ticket);
      }

      if (!existing) {
        ordersById.set(orderKey, {
          ...order,
          tickets: uniqueTickets,
        });
      } else {
        ordersById.set(orderKey, {
          ...existing,
          tickets: uniqueTickets,
        });
      }
    }
  }

  return Array.from(ordersById.values()).sort(
    (first, second) =>
      new Date(second.created_at).getTime() -
      new Date(first.created_at).getTime(),
  );
}

function saveLastPhone(phone: string) {
  const normalized = normalizePhone(phone);
  if (!isValidEthiopianPhone(normalized)) return;
  window.localStorage.setItem(LAST_PHONE_STORAGE_KEY, normalized);
  window.dispatchEvent(new Event(GUEST_STORAGE_CHANGED_EVENT));
}

function parseCachedTicketsMap(raw: string): Record<string, PortalOrder[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as
      | Partial<CachedTicketsStore>
      | Partial<CachedTicketsEntry>
      | null;
    if (!parsed || typeof parsed !== "object") return {};

    if (
      "byPhone" in parsed &&
      parsed.byPhone &&
      typeof parsed.byPhone === "object" &&
      !Array.isArray(parsed.byPhone)
    ) {
      const result: Record<string, PortalOrder[]> = {};
      for (const [phone, orders] of Object.entries(parsed.byPhone)) {
        const normalized = normalizePhone(phone);
        if (isValidEthiopianPhone(normalized) && Array.isArray(orders)) {
          result[normalized] = orders;
        }
      }
      return result;
    }

    if (
      "phone" in parsed &&
      typeof parsed.phone === "string" &&
      "orders" in parsed &&
      Array.isArray(parsed.orders)
    ) {
      const normalized = normalizePhone(parsed.phone);
      if (isValidEthiopianPhone(normalized)) {
        return { [normalized]: parsed.orders };
      }
    }

    return {};
  } catch {
    return {};
  }
}

function readCachedTicketsMap(): Record<string, PortalOrder[]> {
  try {
    const raw = window.localStorage.getItem(CACHED_TICKETS_STORAGE_KEY) ?? "";
    return parseCachedTicketsMap(raw);
  } catch {
    return {};
  }
}

function readCachedTickets(phone: string): PortalOrder[] | null {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  const map = readCachedTicketsMap();
  return Array.isArray(map[normalized]) ? map[normalized] : null;
}

function saveCachedTicketsBatch(
  entries: Array<{ phone: string; orders: PortalOrder[] }>,
) {
  try {
    const nextMap = { ...readCachedTicketsMap() };
    let changed = false;

    for (const { phone, orders } of entries) {
      const normalized = normalizePhone(phone);
      if (!isValidEthiopianPhone(normalized)) continue;
      nextMap[normalized] = orders;
      changed = true;
    }

    if (!changed) return;
    const payload: CachedTicketsStore = { byPhone: nextMap };
    window.localStorage.setItem(
      CACHED_TICKETS_STORAGE_KEY,
      JSON.stringify(payload),
    );
    window.dispatchEvent(new Event(GUEST_STORAGE_CHANGED_EVENT));
  } catch (error) {
    console.error("Could not cache tickets in local storage.", {
      message:
        error instanceof Error ? error.message : "Unknown storage error",
    });
  }
}

function clearSavedGuestSession() {
  try {
    window.localStorage.removeItem(LAST_PHONE_STORAGE_KEY);
    window.localStorage.removeItem(CACHED_TICKETS_STORAGE_KEY);
  } catch (error) {
    console.error("Could not clear saved tickets from local storage.", {
      message:
        error instanceof Error ? error.message : "Unknown storage error",
    });
  }
  try {
    window.sessionStorage.removeItem(CHECKOUT_PHONE_SESSION_KEY);
    window.sessionStorage.removeItem(CHECKOUT_ORDER_REF_SESSION_KEY);
  } catch (error) {
    console.error("Could not clear the checkout phone for this session.", {
      message:
        error instanceof Error ? error.message : "Unknown storage error",
    });
  }
  window.dispatchEvent(new Event(CHECKOUT_SESSION_CHANGED_EVENT));
  window.dispatchEvent(new Event(GUEST_STORAGE_CHANGED_EVENT));
}

async function fetchCustomerOrders(phone: string, signal?: AbortSignal) {
  const response = await fetch("/api/tickets/lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ phone }),
    signal,
  });
  const result = (await response.json()) as {
    orders?: PortalOrder[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(result.error ?? "Could not load tickets. Please try again.");
  }
  if (!Array.isArray(result.orders)) {
    throw new Error("Ticket lookup returned an invalid response.");
  }
  return result.orders;
}

const SERVER_RECENT_SNAPSHOT = "\u0000server";
const EMPTY_RECENT_SNAPSHOT = "\u0000empty-recent";
const RECENT_STORAGE_UNAVAILABLE = "\u0000recent-unavailable";

function normalizeTicketNumber(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function subscribeToRecentPhones(onStoreChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (
      event.key === null ||
      event.key === RECENT_PHONES_STORAGE_KEY
    ) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorage);
  window.addEventListener(RECENT_PHONES_CHANGED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(RECENT_PHONES_CHANGED_EVENT, onStoreChange);
  };
}

function getRecentPhonesSnapshot() {
  try {
    return (
      window.localStorage.getItem(RECENT_PHONES_STORAGE_KEY) ??
      EMPTY_RECENT_SNAPSHOT
    );
  } catch {
    return RECENT_STORAGE_UNAVAILABLE;
  }
}

function getServerRecentPhonesSnapshot() {
  return SERVER_RECENT_SNAPSHOT;
}

function subscribeToLocation(onStoreChange: () => void) {
  window.addEventListener("popstate", onStoreChange);
  return () => window.removeEventListener("popstate", onStoreChange);
}

function getLocationSnapshot() {
  return window.location.search;
}

function getServerLocationSnapshot() {
  return "";
}

function subscribeToCheckoutPhone(onStoreChange: () => void) {
  window.addEventListener(CHECKOUT_SESSION_CHANGED_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(
      CHECKOUT_SESSION_CHANGED_EVENT,
      onStoreChange,
    );
}

function getCheckoutPhoneSnapshot() {
  try {
    return window.sessionStorage.getItem(CHECKOUT_PHONE_SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

function getServerCheckoutPhoneSnapshot() {
  return "";
}

function subscribeToCheckoutOrderRef(onStoreChange: () => void) {
  window.addEventListener(CHECKOUT_SESSION_CHANGED_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(
      CHECKOUT_SESSION_CHANGED_EVENT,
      onStoreChange,
    );
}

function getCheckoutOrderRefSnapshot() {
  try {
    return (
      window.sessionStorage.getItem(CHECKOUT_ORDER_REF_SESSION_KEY) ?? ""
    );
  } catch {
    return "";
  }
}

function getServerCheckoutOrderRefSnapshot() {
  return "";
}

function subscribeToSavedPhones(onStoreChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (event.key === null || event.key === SAVED_PHONES_STORAGE_KEY) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorage);
  window.addEventListener(SAVED_PHONES_CHANGED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(SAVED_PHONES_CHANGED_EVENT, onStoreChange);
  };
}

function getSavedPhonesSnapshot() {
  try {
    return window.localStorage.getItem(SAVED_PHONES_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribeToGuestStorage(onStoreChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (
      event.key === null ||
      event.key === LAST_PHONE_STORAGE_KEY ||
      event.key === CACHED_TICKETS_STORAGE_KEY
    ) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorage);
  window.addEventListener(GUEST_STORAGE_CHANGED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(GUEST_STORAGE_CHANGED_EVENT, onStoreChange);
  };
}

function getLastPhoneSnapshot() {
  try {
    const saved = window.localStorage.getItem(LAST_PHONE_STORAGE_KEY) ?? "";
    const normalized = normalizePhone(saved);
    return isValidEthiopianPhone(normalized) ? normalized : "";
  } catch {
    return "";
  }
}

function getCachedTicketsSnapshot() {
  try {
    return window.localStorage.getItem(CACHED_TICKETS_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function getServerEmptySnapshot() {
  return "";
}

function PhoneIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5 text-gray-400"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="M5 4h3l2 5-2 1.5a15 15 0 0 0 5.5 5.5L17 14l3 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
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

type TicketCardDetails = {
  lotteryName: string;
  ticketNumber: string;
  customerName: string;
  orderRef: string;
};

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(
    x + width,
    y + height,
    x + width - radius,
    y + height,
  );
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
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

function downloadTicketPng(details: TicketCardDetails) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 675;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Ticket image could not be created.");

  const background = context.createLinearGradient(0, 0, 1200, 675);
  background.addColorStop(0, "#e7f5f2");
  background.addColorStop(1, "#f7faf9");
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.shadowColor = "rgba(15, 23, 42, 0.14)";
  context.shadowBlur = 28;
  context.shadowOffsetY = 12;
  roundedRect(context, 54, 46, 1092, 583, 34);
  context.fillStyle = "#ffffff";
  context.fill();
  context.shadowColor = "transparent";
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;

  const brandGradient = context.createLinearGradient(88, 82, 176, 170);
  brandGradient.addColorStop(0, "#0d9488");
  brandGradient.addColorStop(1, "#047857");
  roundedRect(context, 88, 82, 88, 88, 22);
  context.fillStyle = brandGradient;
  context.fill();
  drawTrophy(context, 106, 100, 52);

  context.fillStyle = "#0f172a";
  context.font = "700 40px Arial, sans-serif";
  context.fillText("አራዳ", 198, 123);
  context.fillStyle = "#64748b";
  context.font = "600 17px Arial, sans-serif";
  context.fillText("DIGITAL LOTTERY", 200, 151);

  roundedRect(context, 864, 98, 250, 48, 24);
  context.fillStyle = "#ecfdf5";
  context.fill();
  context.fillStyle = "#047857";
  context.font = "700 16px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText("CONFIRMED TICKET", 989, 128);
  context.textAlign = "left";

  context.strokeStyle = "#e2e8f0";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(88, 202);
  context.lineTo(1112, 202);
  context.stroke();

  context.fillStyle = "#64748b";
  context.font = "600 18px Arial, sans-serif";
  context.fillText("LOTTERY", 92, 250);
  context.fillStyle = "#0f172a";
  context.font = "700 30px Arial, sans-serif";
  context.fillText(details.lotteryName.slice(0, 42), 92, 290);

  context.fillStyle = "#64748b";
  context.font = "600 18px Arial, sans-serif";
  context.fillText("TICKET NUMBER", 92, 356);
  context.fillStyle = "#0f766e";
  context.font = "700 68px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.fillText(details.ticketNumber.slice(0, 18), 92, 438);

  context.strokeStyle = "#e2e8f0";
  context.beginPath();
  context.moveTo(88, 478);
  context.lineTo(1112, 478);
  context.stroke();

  const fields = [
    { label: "CUSTOMER", value: details.customerName },
    { label: "ORDER REFERENCE", value: details.orderRef },
    { label: "STATUS", value: "ACTIVE / CONFIRMED" },
  ];
  fields.forEach((field, index) => {
    const x = 92 + index * 342;
    context.fillStyle = "#64748b";
    context.font = "600 15px Arial, sans-serif";
    context.fillText(field.label, x, 523);
    context.fillStyle = "#0f172a";
    context.font = "700 19px Arial, sans-serif";
    context.fillText(field.value.slice(0, 28), x, 558);
  });

  context.fillStyle = "#94a3b8";
  context.font = "500 14px Arial, sans-serif";
  context.fillText(
    "Keep this ticket safe and check the official draw results.",
    92,
    594,
  );

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `arada-${details.ticketNumber.replace(/[^a-z0-9-]/gi, "")}.png`;
  link.click();
}

export default function MyTicketsPage() {
  const recentSnapshot = useSyncExternalStore(
    subscribeToRecentPhones,
    getRecentPhonesSnapshot,
    getServerRecentPhonesSnapshot,
  );
  const locationSnapshot = useSyncExternalStore(
    subscribeToLocation,
    getLocationSnapshot,
    getServerLocationSnapshot,
  );
  const checkoutPhone = useSyncExternalStore(
    subscribeToCheckoutPhone,
    getCheckoutPhoneSnapshot,
    getServerCheckoutPhoneSnapshot,
  );
  const checkoutOrderRef = useSyncExternalStore(
    subscribeToCheckoutOrderRef,
    getCheckoutOrderRefSnapshot,
    getServerCheckoutOrderRefSnapshot,
  );
  const savedPhonesSnapshot = useSyncExternalStore(
    subscribeToSavedPhones,
    getSavedPhonesSnapshot,
    getServerEmptySnapshot,
  );
  const savedLastPhone = useSyncExternalStore(
    subscribeToGuestStorage,
    getLastPhoneSnapshot,
    getServerEmptySnapshot,
  );
  const cachedTicketsSnapshot = useSyncExternalStore(
    subscribeToGuestStorage,
    getCachedTicketsSnapshot,
    getServerEmptySnapshot,
  );
  const savedPhones = useMemo(
    () => parseSavedPhonesSnapshot(savedPhonesSnapshot),
    [savedPhonesSnapshot],
  );
  const recentData = useMemo(() => {
    if (
      recentSnapshot === SERVER_RECENT_SNAPSHOT ||
      recentSnapshot === EMPTY_RECENT_SNAPSHOT
    ) {
      return { phones: [] as string[], error: "" };
    }
    if (recentSnapshot === RECENT_STORAGE_UNAVAILABLE) {
      return {
        phones: [] as string[],
        error: "Recent phone numbers could not be read from this browser.",
      };
    }

    try {
      return {
        phones: parseRecentPhonesSnapshot(recentSnapshot),
        error: "",
      };
    } catch (error) {
      return {
        phones: [] as string[],
        error:
          error instanceof Error
            ? error.message
            : "Recent phone numbers could not be read.",
      };
    }
  }, [recentSnapshot]);
  const [orders, setOrders] = useState<PortalOrder[]>([]);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [refreshingLookup, setRefreshingLookup] = useState(false);
  const [lookupSequence, setLookupSequence] = useState(0);
  const [loadedPhonesKey, setLoadedPhonesKey] = useState("");
  const [databaseError, setDatabaseError] = useState("");
  const [phoneInputOverride, setPhoneInputOverride] = useState<string | null>(
    null,
  );
  const [searchedPhoneOverride, setSearchedPhoneOverride] = useState<
    string | null
  >(null);
  const [toastOverride, setToastOverride] = useState<PortalToast[] | null>(
    null,
  );
  const [storageMessage, setStorageMessage] = useState("");
  const [checkError, setCheckError] = useState("");
  const [checkingTicket, setCheckingTicket] = useState(false);
  const [tab, setTab] = useState<PortalTab>("tickets");
  const [filter, setFilter] = useState<TicketFilter>("all");
  const [ticketSearch, setTicketSearch] = useState("");
  const [ticketLookup, setTicketLookup] = useState("");
  const [lotteryFilter, setLotteryFilter] = useState("all");
  const [ticketCheckResults, setTicketCheckResults] = useState<
    TicketCheckResult[]
  >([]);
  const [ticketNotFound, setTicketNotFound] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const phoneInputTouched = useRef(false);
  const lookupControllerRef = useRef<AbortController | null>(null);
  const startedLookupRef = useRef<string | null>(null);
  const loadedPhonesKeyRef = useRef("");
  const hasCachedOrdersRef = useRef(false);
  const recentPhones = recentData.phones;
  const queryParams = useMemo(
    () => new URLSearchParams(locationSnapshot),
    [locationSnapshot],
  );
  const devicePhones = useMemo(
    () =>
      normalizeAndDedupePhones([
        checkoutPhone,
        ...savedPhones,
        savedLastPhone,
      ]),
    [checkoutPhone, savedPhones, savedLastPhone],
  );
  const activePhones = useMemo(() => {
    if (searchedPhoneOverride === null) {
      return devicePhones;
    }
    if (!searchedPhoneOverride.trim()) {
      return [];
    }
    return normalizeAndDedupePhones([searchedPhoneOverride]);
  }, [devicePhones, searchedPhoneOverride]);
  const activePhonesKey = activePhones.join(",");
  const hasInvalidManualSearch =
    searchedPhoneOverride !== null &&
    searchedPhoneOverride.trim() !== "" &&
    activePhones.length === 0;
  const phoneInput =
    phoneInputOverride ??
    (checkoutPhone || (devicePhones.length === 1 ? devicePhones[0] : ""));
  const orderSentFromQuery = queryParams.get("orderSent") === "1";
  const cachedOrdersMap = useMemo(
    () => parseCachedTicketsMap(cachedTicketsSnapshot),
    [cachedTicketsSnapshot],
  );
  const cachedOrdersForActivePhones = useMemo(() => {
    if (activePhones.length === 0) return null;
    const cachedLists: PortalOrder[][] = [];
    for (const phone of activePhones) {
      if (Array.isArray(cachedOrdersMap[phone])) {
        cachedLists.push(cachedOrdersMap[phone]);
      }
    }
    if (cachedLists.length === 0) return null;
    return mergeAndDeduplicateOrders(cachedLists);
  }, [activePhones, cachedOrdersMap]);
  const hasServerOrdersForActivePhones =
    Boolean(activePhonesKey) && loadedPhonesKey === activePhonesKey;
  const ordersReady =
    hasServerOrdersForActivePhones || cachedOrdersForActivePhones !== null;
  const phoneOrders = useMemo(
    () =>
      hasServerOrdersForActivePhones
        ? orders
        : (cachedOrdersForActivePhones ?? []),
    [hasServerOrdersForActivePhones, orders, cachedOrdersForActivePhones],
  );
  const lotteryOptions = Array.from(
    new Map(
      phoneOrders.map((order) => [
        String(order.lottery_id),
        { id: String(order.lottery_id), name: order.lottery_title },
      ]),
    ).values(),
  );
  const queryToasts = useMemo(() => {
    if (activePhones.length === 0) return [];

    const notifications: PortalToast[] = [];
    const normalizedCheckoutPhone = normalizePhone(checkoutPhone);
    const isOrderArrival =
      orderSentFromQuery &&
      searchedPhoneOverride === null &&
      Boolean(checkoutPhone) &&
      Boolean(checkoutOrderRef) &&
      isValidEthiopianPhone(normalizedCheckoutPhone);
    if (isOrderArrival) {
      const requestedCount = Number(queryParams.get("count"));
      const arrivedOrder = phoneOrders.find(
        (order) =>
          order.order_ref.toLowerCase() === checkoutOrderRef.toLowerCase(),
      );
      const count = ordersReady
        ? arrivedOrder?.tickets.length ?? 0
        : Number.isSafeInteger(requestedCount) && requestedCount >= 0
          ? requestedCount
          : "?";
      const ticketWord = count === 1 ? "ticket" : "tickets";
      notifications.push({
        id: "order-sent",
        title: "Order Sent",
        message: `Order sent! ${count} ${ticketWord} held for ${checkoutPhone}. Your tickets become active once payment is checked.`,
      });
    }

    if (ordersReady && phoneOrders.length > 0) {
      const foundLotteryCount = new Set(
        phoneOrders.map((order) => String(order.lottery_id)),
      ).size;
      notifications.push({
        id: "tickets-found",
        title: "Tickets Found",
        message: `Found tickets in ${foundLotteryCount} lottery(s).`,
      });
    }
    return notifications;
  }, [
    activePhones.length,
    orderSentFromQuery,
    ordersReady,
    phoneOrders,
    queryParams,
    checkoutPhone,
    checkoutOrderRef,
    searchedPhoneOverride,
  ]);
  const visibleToasts = toastOverride ?? queryToasts;
  const storageError =
    recentData.error ||
    storageMessage ||
    (ordersReady ? databaseError : "");
  const activeCount = phoneOrders.reduce(
    (total, order) =>
      total +
      order.tickets.filter((ticket) =>
        ["active", "confirmed", "approved"].includes(
          ticket.status.toLowerCase(),
        ),
      ).length,
    0,
  );
  const pendingCount = phoneOrders.reduce(
    (total, order) =>
      total +
      order.tickets.filter((ticket) => ticket.status.toLowerCase() === "pending")
        .length,
    0,
  );

  const filteredOrders = phoneOrders
    .filter((order) => {
      if (
        filter !== "all" &&
        order.status.toLowerCase() !== filter &&
        !order.tickets.some(
          (ticket) => ticket.status.toLowerCase() === filter,
        )
      ) {
        return false;
      }
      return (
        !ticketSearch ||
        order.tickets.some((ticket) =>
          ticket.ticket_number
            .toLowerCase()
            .includes(ticketSearch.trim().toLowerCase()),
        )
      );
    })
    .sort(
      (first, second) =>
        new Date(second.created_at).getTime() -
        new Date(first.created_at).getTime(),
    );
  const groupedOrders = filteredOrders.reduce((groups, order) => {
    const groupKey = String(order.lottery_id);
    const group = groups.get(groupKey) ?? [];
    group.push(order);
    groups.set(groupKey, group);
    return groups;
  }, new Map<string, PortalOrder[]>());

  useEffect(() => {
    loadedPhonesKeyRef.current = loadedPhonesKey;
    hasCachedOrdersRef.current = cachedOrdersForActivePhones !== null;
  }, [loadedPhonesKey, cachedOrdersForActivePhones]);

  useEffect(() => {
    if (!orderSentFromQuery || !checkoutPhone) return;
    const normalized = normalizePhone(checkoutPhone);
    if (!isValidEthiopianPhone(normalized)) return;
    if (!savedPhones.includes(normalized)) {
      try {
        saveDevicePhone(normalized);
      } catch (error) {
        console.error("Could not save checkout phone to device list.", {
          message:
            error instanceof Error ? error.message : "Unknown storage error",
        });
      }
    }
  }, [checkoutPhone, orderSentFromQuery, savedPhones]);

  useEffect(() => {
    function prefillFromUser(user: User | null) {
      if (
        orderSentFromQuery ||
        checkoutPhone ||
        savedLastPhone ||
        savedPhones.length > 0 ||
        phoneInputTouched.current ||
        !user
      ) {
        return;
      }
      const phone = user.user_metadata.phone ?? user.phone;
      if (typeof phone === "string" && phone.trim()) {
        setPhoneInputOverride((current) => current ?? phone.trim());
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
  }, [checkoutPhone, orderSentFromQuery, savedLastPhone, savedPhones.length]);

  function downloadCustomerTicket(order: PortalOrder, ticket: PortalTicket) {
    setDownloadError("");
    try {
      downloadTicketPng({
        lotteryName: order.lottery_title,
        ticketNumber: ticket.ticket_number,
        customerName: order.customer_name,
        orderRef: order.order_ref,
      });
    } catch (error) {
      setDownloadError(
        error instanceof Error
          ? error.message
          : "Ticket image could not be downloaded.",
      );
    }
  }

  useEffect(() => {
    if (!activePhonesKey) {
      return;
    }

    const phonesToFetch = activePhonesKey.split(",").filter(Boolean);
    if (phonesToFetch.length === 0) {
      return;
    }

    const requestKey = `${lookupSequence}:${activePhonesKey}`;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      if (startedLookupRef.current === requestKey) return;
      startedLookupRef.current = requestKey;
      lookupControllerRef.current = controller;
      const hasExistingOrders =
        loadedPhonesKeyRef.current === activePhonesKey ||
        hasCachedOrdersRef.current;
      setLoadingLookup(!hasExistingOrders);
      setRefreshingLookup(hasExistingOrders);

      void Promise.allSettled(
        phonesToFetch.map(async (phone) => ({
          phone,
          orders: await fetchCustomerOrders(phone, controller.signal),
        })),
      )
        .then((results) => {
          if (controller.signal.aborted) return;

          const currentCache = readCachedTicketsMap();
          const fulfilledEntries: Array<{
            phone: string;
            orders: PortalOrder[];
          }> = [];
          const orderLists: PortalOrder[][] = [];
          let firstErrorMessage = "";

          results.forEach((result, index) => {
            const phone = phonesToFetch[index];
            if (result.status === "fulfilled") {
              fulfilledEntries.push(result.value);
              orderLists.push(result.value.orders);
            } else {
              if (!firstErrorMessage) {
                firstErrorMessage =
                  result.reason instanceof Error
                    ? result.reason.message
                    : "Could not connect to the ticket service. Please try again.";
              }
              if (Array.isArray(currentCache[phone])) {
                orderLists.push(currentCache[phone]);
              }
            }
          });

          if (fulfilledEntries.length > 0) {
            saveCachedTicketsBatch(fulfilledEntries);
            const merged = mergeAndDeduplicateOrders(orderLists);
            loadedPhonesKeyRef.current = activePhonesKey;
            setOrders(merged);
            setLoadedPhonesKey(activePhonesKey);
            setDatabaseError(
              fulfilledEntries.length < phonesToFetch.length
                ? firstErrorMessage
                : "",
            );
            return;
          }

          if (
            loadedPhonesKeyRef.current === activePhonesKey ||
            hasCachedOrdersRef.current
          ) {
            setDatabaseError(firstErrorMessage);
            return;
          }

          loadedPhonesKeyRef.current = activePhonesKey;
          setOrders([]);
          setDatabaseError(firstErrorMessage);
          setLoadedPhonesKey(activePhonesKey);
        })
        .finally(() => {
          if (lookupControllerRef.current === controller) {
            lookupControllerRef.current = null;
            setLoadingLookup(false);
            setRefreshingLookup(false);
          }
        });
    }, 0);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
      if (lookupControllerRef.current === controller) {
        lookupControllerRef.current = null;
      }
    };
  }, [lookupSequence, activePhonesKey]);

  function searchByPhone(phone: string) {
    const trimmedPhone = phone.trim();
    const normalized = normalizePhone(trimmedPhone);
    const effectivePhone = isValidEthiopianPhone(normalized)
      ? normalized
      : trimmedPhone;
    const cachedOrders = isValidEthiopianPhone(normalized)
      ? readCachedTickets(normalized)
      : null;

    phoneInputTouched.current = true;
    setPhoneInputOverride(effectivePhone);
    setSearchedPhoneOverride(effectivePhone);
    setLoadingLookup(false);
    setRefreshingLookup(false);
    setLookupSequence((current) => current + 1);
    if (cachedOrders && isValidEthiopianPhone(normalized)) {
      loadedPhonesKeyRef.current = normalized;
      setLoadedPhonesKey(normalized);
      setOrders(cachedOrders);
    } else {
      loadedPhonesKeyRef.current = "";
      setLoadedPhonesKey("");
      setOrders([]);
    }
    setDatabaseError("");
    setTicketSearch("");
    setTicketLookup("");
    setLotteryFilter("all");
    setTicketCheckResults([]);
    setTicketNotFound(false);
    setCheckError("");
    setToastOverride(null);
    if (isValidEthiopianPhone(normalized)) {
      try {
        saveLastPhone(normalized);
      } catch (error) {
        console.error("Could not save phone number in local storage.", {
          message:
            error instanceof Error ? error.message : "Unknown storage error",
        });
      }
    }
    try {
      window.sessionStorage.removeItem(CHECKOUT_PHONE_SESSION_KEY);
      window.sessionStorage.removeItem(CHECKOUT_ORDER_REF_SESSION_KEY);
    } catch (error) {
      console.error("Could not clear the checkout phone for this session.", {
        message:
          error instanceof Error ? error.message : "Unknown storage error",
      });
    }
    window.dispatchEvent(new Event(CHECKOUT_SESSION_CHANGED_EVENT));

    if (effectivePhone) {
      try {
        saveRecentPhone(effectivePhone);
        setStorageMessage("");
      } catch (error) {
        setStorageMessage(
          error instanceof Error
            ? error.message
            : "Recent phone numbers could not be saved.",
        );
      }
    }
  }

  function showAllSavedPhones() {
    phoneInputTouched.current = true;
    startedLookupRef.current = null;
    loadedPhonesKeyRef.current = "";
    setPhoneInputOverride(null);
    setSearchedPhoneOverride(null);
    setLoadingLookup(false);
    setRefreshingLookup(false);
    setLookupSequence((current) => current + 1);
    setDatabaseError("");
    setTicketSearch("");
    setTicketLookup("");
    setLotteryFilter("all");
    setTicketCheckResults([]);
    setTicketNotFound(false);
    setCheckError("");
    setToastOverride(null);
  }

  function submitPhoneSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    searchByPhone(phoneInput);
  }

  function clearPhoneSearch() {
    phoneInputTouched.current = true;
    startedLookupRef.current = null;
    loadedPhonesKeyRef.current = "";
    hasCachedOrdersRef.current = false;
    setPhoneInputOverride("");
    setSearchedPhoneOverride("");
    setLoadingLookup(false);
    setRefreshingLookup(false);
    setOrders([]);
    setLoadedPhonesKey("");
    setDatabaseError("");
    setTicketSearch("");
    setTicketLookup("");
    setLotteryFilter("all");
    setTicketCheckResults([]);
    setTicketNotFound(false);
    setToastOverride([]);
    clearSavedGuestSession();
  }

  function clearRecent() {
    try {
      clearRecentPhones();
      setStorageMessage("");
    } catch (error) {
      setStorageMessage(
        error instanceof Error
          ? error.message
          : "Recent phone numbers could not be cleared.",
      );
    }
  }

  async function checkTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const searchValue = ticketLookup.trim().toLowerCase();
    if (!searchValue) {
      setTicketCheckResults([]);
      setTicketNotFound(true);
      return;
    }
    if (activePhones.length === 0 || hasInvalidManualSearch) {
      setCheckError("Enter your phone number first.");
      return;
    }

    setCheckingTicket(true);
    setCheckError("");
    setTicketNotFound(false);
    setTicketCheckResults([]);
    try {
      const results = await Promise.all(
        activePhones.map(async (phone) => ({
          phone,
          orders: await fetchCustomerOrders(phone),
        })),
      );
      saveCachedTicketsBatch(results);
      const customerOrders = mergeAndDeduplicateOrders(
        results.map((entry) => entry.orders),
      );
      const lotteryOrders = customerOrders.filter(
        (order) =>
          lotteryFilter === "all" ||
          String(order.lottery_id) === lotteryFilter,
      );
      const allTickets = lotteryOrders.flatMap((order) => order.tickets);
      const matchingOrders = lotteryOrders.filter((order) =>
        order.order_ref.toLowerCase().includes(searchValue),
      );
      const matchingOrderIds = new Set(
        matchingOrders.map((order) => String(order.id)),
      );
      const normalizedTicket = normalizeTicketNumber(searchValue);
      const matchingTickets = allTickets.filter((ticket) => {
        const normalizedSavedTicket = normalizeTicketNumber(
          ticket.ticket_number,
        );
        const isNumberMatch =
          normalizedSavedTicket === normalizedTicket ||
          normalizedSavedTicket.endsWith(normalizedTicket);
        return (
          isNumberMatch &&
          !matchingOrderIds.has(String(ticket.order_id))
        );
      });

      const referencedOrderIds = new Set(
        matchingTickets.map((ticket) => String(ticket.order_id)),
      );
      const relatedOrderIds = new Set([
        ...matchingOrderIds,
        ...referencedOrderIds,
      ]);
      const relatedTickets = allTickets.filter((ticket) =>
        relatedOrderIds.has(String(ticket.order_id)),
      );
      const orderById = new Map(
        lotteryOrders.map((order) => [String(order.id), order]),
      );
      const lotteryById = new Map(
        customerOrders.map((order) => [
          String(order.lottery_id),
          order.lottery_title,
        ]),
      );
      const resultRows: TicketCheckResult[] = [];

      for (const order of matchingOrders) {
        const tickets = relatedTickets
          .filter((ticket) => String(ticket.order_id) === String(order.id))
          .map((ticket) => ticket.ticket_number);
        resultRows.push({
          lotteryName:
            lotteryById.get(String(order.lottery_id)) ??
            `Lottery ${order.lottery_id}`,
          orderRef: order.order_ref,
          status: order.status,
          tickets,
          matchedBy: "reference",
        });
      }
      for (const ticket of matchingTickets) {
        const order = orderById.get(String(ticket.order_id));
        resultRows.push({
          lotteryName:
            lotteryById.get(String(ticket.lottery_id)) ??
            `Lottery ${ticket.lottery_id}`,
          orderRef: order?.order_ref ?? "Order unavailable",
          status: ticket.status,
          tickets: [ticket.ticket_number],
          matchedBy: "ticket",
        });
      }

      setTicketCheckResults(resultRows);
      setTicketNotFound(resultRows.length === 0);
    } catch (error) {
      setCheckError(
        error instanceof Error
          ? error.message
          : "Could not connect to the ticket service. Please try again.",
      );
    } finally {
      setCheckingTicket(false);
    }
  }

  return (
    <>
      {visibleToasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-50 px-4 sm:top-24">
          <div
            aria-live="polite"
            className="mx-auto flex max-w-xl flex-col gap-2"
          >
            {visibleToasts.map((toast) => (
              <div
                key={toast.id}
                className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-lg shadow-emerald-950/10"
              >
                <span
                  aria-hidden="true"
                  className="mt-1 size-2 shrink-0 rounded-full bg-emerald-500"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-emerald-900">
                    {toast.title}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-gray-600">
                    {toast.message}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Dismiss ${toast.title} notification`}
                  onClick={() =>
                    setToastOverride((current) =>
                      (current ?? visibleToasts).filter(
                        (item) => item.id !== toast.id,
                      ),
                    )
                  }
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                >
                  <CloseIcon />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-5 pb-10 sm:px-6 sm:py-8">
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
                  My Tickets
                </h1>
                {activePhones.length === 1 && (
                  <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 sm:text-sm">
                    {activePhones[0]}
                  </span>
                )}
                {activePhones.length > 1 && (
                  <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 sm:text-sm">
                    {activePhones.length} saved phones
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-gray-500">
                Keep track of your lottery tickets.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
              <span className="size-2 rounded-full bg-amber-400" />
              {refreshingLookup ? "Refreshing..." : "Auto-Updating"}
            </span>
          </div>

          <div
            aria-label="Customer portal sections"
            className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1"
            role="tablist"
          >
            <button
              type="button"
              id="my-tickets-tab"
              role="tab"
              aria-selected={tab === "tickets"}
              aria-controls="my-tickets-panel"
              onClick={() => setTab("tickets")}
              className={`min-h-10 rounded-lg px-3 text-sm font-semibold transition ${
                tab === "tickets"
                  ? "bg-white text-teal-800 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              My Tickets
            </button>
            <button
              type="button"
              id="check-ticket-tab"
              role="tab"
              aria-selected={tab === "check"}
              aria-controls="check-ticket-panel"
              onClick={() => setTab("check")}
              className={`min-h-10 rounded-lg px-3 text-sm font-semibold transition ${
                tab === "check"
                  ? "bg-white text-teal-800 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              Check Ticket
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
          <form
            onSubmit={submitPhoneSearch}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search by phone number</span>
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                <PhoneIcon />
              </span>
              <input
                type="tel"
                required
                value={phoneInput}
                onChange={(event) => {
                  phoneInputTouched.current = true;
                  setPhoneInputOverride(event.target.value);
                }}
                placeholder="Search by phone number"
                className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-10 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
              />
              {phoneInput && (
                <button
                  type="button"
                  aria-label="Clear phone search"
                  onClick={clearPhoneSearch}
                  className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                >
                  <CloseIcon />
                </button>
              )}
            </label>
            <button
              type="submit"
              className="min-h-11 rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700"
            >
              Find
            </button>
            {searchedPhoneOverride !== null && devicePhones.length > 0 && (
              <button
                type="button"
                onClick={showAllSavedPhones}
                className="min-h-11 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-medium text-teal-800 transition hover:bg-teal-100"
              >
                All saved ({devicePhones.length})
              </button>
            )}
            {(activePhones.length > 0 || phoneInput) && (
              <button
                type="button"
                onClick={clearPhoneSearch}
                className="min-h-11 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-600 transition hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900"
              >
                Clear saved number / Switch phone
              </button>
            )}
          </form>

          {recentPhones.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-gray-500">
                Recent:
              </span>
              {recentPhones.map((phone) => (
                <button
                  key={phone}
                  type="button"
                  onClick={() => searchByPhone(phone)}
                  className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition hover:border-teal-300 hover:text-teal-700"
                >
                  {phone}
                </button>
              ))}
              <button
                type="button"
                onClick={clearRecent}
                className="px-2 py-1 text-xs font-medium text-gray-400 underline-offset-2 hover:text-gray-700 hover:underline"
              >
                Clear
              </button>
            </div>
          )}
          {storageError && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {storageError}
            </p>
          )}
        </section>

        {tab === "tickets" ? (
          <div id="my-tickets-panel" role="tabpanel" aria-labelledby="my-tickets-tab">
            <section className="mb-4 grid grid-cols-2 gap-3">
              {[
                {
                  label: "Active",
                  value: activeCount,
                  tone: "text-emerald-700",
                  dot: "bg-emerald-500",
                },
                {
                  label: "Pending",
                  value: pendingCount,
                  tone: "text-amber-700",
                  dot: "bg-amber-400",
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200"
                >
                  <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
                    <span
                      aria-hidden="true"
                      className={`size-2 rounded-full ${stat.dot}`}
                    />
                    {stat.label}
                  </p>
                  <p className={`mt-2 text-2xl font-bold ${stat.tone}`}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div
                  aria-label="Filter tickets by status"
                  className="flex flex-wrap gap-2"
                  role="group"
                >
                  {(["all", "active", "pending", "rejected"] as const).map(
                    (value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                      className={`min-h-9 rounded-full border px-3.5 text-sm font-medium capitalize transition ${
                        filter === value
                          ? "border-teal-600 bg-teal-50 text-teal-800"
                          : "border-gray-200 text-gray-500 hover:border-gray-300"
                      }`}
                    >
                      {value === "all" ? "All" : value}
                    </button>
                    ),
                  )}
                </div>
                <label className="relative block sm:w-64">
                  <span className="sr-only">Search ticket number</span>
                  <input
                    type="search"
                    value={ticketSearch}
                    onChange={(event) => setTicketSearch(event.target.value)}
                    placeholder="Ticket #..."
                    className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
                  />
                </label>
              </div>

              {hasInvalidManualSearch ? (
                <p className="mt-6 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  Enter a valid Ethiopian mobile number (e.g. 0911223344).
                </p>
              ) : activePhones.length === 0 ? (
                <p className="mt-6 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  Search by phone number to view ticket orders.
                </p>
              ) : loadingLookup ? (
                <p className="mt-6 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  Loading your tickets...
                </p>
              ) : !ordersReady && !databaseError ? (
                <p className="mt-6 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  Loading your tickets...
                </p>
              ) : groupedOrders.size === 0 ? (
                <p className="mt-6 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  {phoneOrders.length > 0
                    ? "No tickets match the selected filter."
                    : "No tickets found for this phone number."}
                </p>
              ) : (
                <div className="mt-5 space-y-4">
                  {downloadError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
                    >
                      {downloadError}
                    </p>
                  )}
                  {Array.from(groupedOrders.entries()).map(
                    ([lotteryId, lotteryOrders]) => {
                      const allTickets = lotteryOrders.flatMap((order) =>
                        order.tickets
                          .filter((ticket) =>
                            ticket.ticket_number
                              .toLowerCase()
                              .includes(ticketSearch.trim().toLowerCase()),
                          )
                          .map((ticket) => ({ order, ticket })),
                      );
                      const firstOrder = lotteryOrders[0];
                      const totalAmount = lotteryOrders.reduce(
                        (total, order) => total + order.total_amount,
                        0,
                      );

                      return (
                        <article
                          key={lotteryId}
                          className="overflow-hidden rounded-2xl border border-gray-200"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3 bg-gray-50 p-4">
                            <div>
                              <div className="flex items-center gap-2">
                                <h2 className="font-semibold text-gray-900">
                                  {firstOrder.lottery_title}
                                </h2>
                                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium capitalize text-emerald-700">
                                  {firstOrder.lottery_status}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-gray-500">
                                Draw date: {formatDrawDate(firstOrder.draw_date)}
                              </p>
                            </div>
                            <div className="flex gap-4 text-right text-xs">
                              <p>
                                <span className="block text-gray-500">
                                  Tickets
                                </span>
                                <span className="mt-0.5 block font-semibold text-gray-900">
                                  {allTickets.length}
                                </span>
                              </p>
                              <p>
                                <span className="block text-gray-500">Total</span>
                                <span className="mt-0.5 block font-semibold text-gray-900">
                                  {totalAmount.toLocaleString()} ETB
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="divide-y divide-gray-100">
                            {lotteryOrders.map((order) => {
                              const orderTickets = allTickets.filter(
                                (item) =>
                                  String(item.order.id) === String(order.id),
                              );
                              if (ticketSearch && orderTickets.length === 0) {
                                return null;
                              }
                              const rejected =
                                order.status.toLowerCase() === "rejected";

                              return (
                                <div
                                  key={order.id}
                                  className={
                                    rejected
                                      ? "border-l-4 border-rose-400 bg-rose-50/40 p-3.5 sm:p-4"
                                      : "p-3.5 sm:p-4"
                                  }
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-gray-400">
                                      <span className="min-w-0 break-all">
                                        Order ref:{" "}
                                        <span className="font-mono font-medium text-gray-600">
                                          {order.order_ref}
                                        </span>
                                      </span>
                                      <span aria-hidden="true">•</span>
                                      <span className="capitalize">
                                        Payment:{" "}
                                        <span className="font-medium text-gray-600">
                                          {order.payment_method}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                                          rejected
                                            ? "bg-rose-50 text-rose-800"
                                            : order.status.toLowerCase() ===
                                                "pending"
                                              ? "bg-amber-50 text-amber-800"
                                              : "bg-emerald-50 text-emerald-800"
                                        }`}
                                      >
                                        {rejected ? "Rejected" : order.status}
                                      </span>
                                      <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                                        {order.tickets.length} Ticket
                                        {order.tickets.length === 1 ? "" : "s"}
                                      </span>
                                    </div>
                                  </div>

                                  {rejected && (
                                    <p className="mt-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-800">
                                      Rejection reason:{" "}
                                      {order.rejection_reason?.trim() ||
                                        "Payment could not be verified"}
                                    </p>
                                  )}

                                  <div className="mt-2.5 divide-y divide-gray-100">
                                    {orderTickets.map(({ ticket }) => {
                                      const ticketStatusLower =
                                        ticket.status.toLowerCase();
                                      const active = [
                                        "active",
                                        "confirmed",
                                        "approved",
                                      ].includes(ticketStatusLower);
                                      const ticketPending =
                                        ticketStatusLower === "pending";
                                      const ticketRejected =
                                        ticketStatusLower === "rejected";

                                      return (
                                        <div
                                          key={ticket.id}
                                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-1"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-mono text-sm font-semibold text-gray-900">
                                              {ticket.ticket_number}
                                            </p>
                                            <p className="mt-0.5 text-xs text-gray-500">
                                              {order.customer_name}
                                            </p>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                                                ticketRejected
                                                  ? "bg-rose-50 text-rose-800"
                                                  : ticketPending
                                                    ? "bg-amber-50 text-amber-800"
                                                    : "bg-emerald-50 text-emerald-800"
                                              }`}
                                            >
                                              {ticket.status}
                                            </span>
                                            {ticketPending && (
                                              <span className="whitespace-nowrap rounded-full bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                                                Waiting approval
                                              </span>
                                            )}
                                            {active && (
                                              <span className="whitespace-nowrap rounded-full bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                                Approved
                                              </span>
                                            )}
                                            {active && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  downloadCustomerTicket(
                                                    order,
                                                    ticket,
                                                  )
                                                }
                                                className="min-h-8 rounded-lg border border-teal-200 px-2.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-50"
                                              >
                                                Download Ticket
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </article>
                      );
                    },
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          <section
            id="check-ticket-panel"
            role="tabpanel"
            aria-labelledby="check-ticket-tab"
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
          >
            <h2 className="text-lg font-semibold text-gray-900">
              Check Ticket
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Search for a ticket or order reference associated with the phone
              number above.
            </p>
            <form onSubmit={checkTicket} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Lottery
                </span>
                <select
                  value={lotteryFilter}
                  onChange={(event) => {
                    setLotteryFilter(event.target.value);
                    setTicketCheckResults([]);
                    setTicketNotFound(false);
                  }}
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
                >
                  <option value="all">All Lotteries</option>
                  {lotteryOptions.map((lottery) => (
                    <option key={lottery.id} value={lottery.id}>
                      {lottery.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-gray-700">
                  Ticket Number or Order Ref
                </span>
                <input
                  type="text"
                  required
                  value={ticketLookup}
                  onChange={(event) => {
                    setTicketLookup(event.target.value);
                    setTicketCheckResults([]);
                    setTicketNotFound(false);
                  }}
                  placeholder="e.g. R1-034, 034, or Order Ref"
                  className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
                />
              </label>
              <button
                type="submit"
                disabled={activePhones.length === 0 || hasInvalidManualSearch || checkingTicket}
                className="min-h-11 w-full rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checkingTicket ? "Checking..." : "Check Ticket"}
              </button>
            </form>

            {checkError && (
              <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {checkError}
              </p>
            )}
            {activePhones.length === 0 || hasInvalidManualSearch ? (
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Find tickets by phone number first.
              </p>
            ) : ticketCheckResults.length > 0 ? (
              <div
                role="status"
                className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
              >
                {ticketCheckResults.map(
                  ({ lotteryName, orderRef, status, tickets, matchedBy }) => (
                  <div
                    key={`${orderRef}-${matchedBy}-${tickets.join(",")}`}
                    className="rounded-lg bg-white/70 p-3"
                  >
                    <p className="text-sm font-semibold text-emerald-900">
                      {lotteryName}
                    </p>
                    <p className="mt-1 text-xs text-emerald-800">
                      Matched by{" "}
                      {matchedBy === "reference"
                        ? "order reference"
                        : "ticket number"}
                      {matchedBy === "reference" && `: ${orderRef}`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {tickets.map((ticket) => (
                        <span
                          key={ticket}
                          className="rounded-md bg-emerald-100 px-2 py-1 font-mono text-xs font-semibold text-emerald-900"
                        >
                          {ticket}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-xs font-medium capitalize text-gray-600">
                      {status.toLowerCase() === "pending"
                        ? "Pending payment approval"
                        : status}
                    </p>
                  </div>
                  ),
                )}
              </div>
            ) : ticketNotFound ? (
              <p
                role="status"
                className="mt-4 rounded-xl bg-gray-50 p-4 text-sm text-gray-600"
              >
                Ticket or order reference not found for this phone number and
                lottery.
              </p>
            ) : null}
          </section>
        )}
      </main>
    </>
  );
}
