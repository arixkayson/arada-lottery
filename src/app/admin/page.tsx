"use client";

import Link from "next/link";
import CountdownTimer from "@/components/countdown-timer";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { FormEvent } from "react";
import { maskEthiopianPhone } from "@/lib/phone-auth";
import type { SiteSettings } from "@/lib/site-settings";
import type {
  LotteryRow,
  OrderRow,
  TicketRow,
} from "../../../lib/database.types";

type AdminTab = "orders" | "lotteries" | "winners" | "settings";
type OrderFilter = "pending" | "approved" | "rejected" | "all";
type Toast = { id: number; message: string; tone: "success" | "error" };
type LotteryStatus = "draft" | "open" | "paused" | "sold_out" | "completed";
type LotteryStatusOption = { value: LotteryStatus; label: string };
const LOTTERY_STATUS_OPTIONS: LotteryStatusOption[] = [
  { value: "draft", label: "Draft" },
  { value: "open", label: "Open" },
  { value: "paused", label: "Paused" },
  { value: "sold_out", label: "Sold out" },
  { value: "completed", label: "Completed" },
];
const QUICK_REJECT_REASONS = [
  "ክፍያው አልተገኘም",
  "የደረሰኝ ቁጥር ተሳስቷል",
  "ያልተሟላ ክፍያ",
];
type UrgencyMode = "auto" | "urgent" | "normal";
const URGENCY_MODE_OPTIONS: { value: UrgencyMode; label: string }[] = [
  { value: "auto", label: "Auto (በራሱ - 1 ቀን ወይም ያነሰ)" },
  { value: "urgent", label: "Force Urgent (ሁልጊዜ በቀይ አሳይ)" },
  { value: "normal", label: "Normal (መደበኛ)" },
];
const DAY_MS = 86_400_000;
type NewLotteryForm = {
  title: string;
  prizeTitle: string;
  secondPrize: string;
  ticketPrice: string;
  totalTickets: string;
  durationDays: string;
  drawTime: string;
  liveUrl: string;
  maxTicketsPerOrder: string;
  status: LotteryStatus;
  urgencyMode: UrgencyMode;
  isFeatured: boolean;
};
type EditLotteryForm = NewLotteryForm & {
  prefix: string;
  winningTicket: string;
};

type SiteSettingsForm = {
  announcement_banner: string;
  hero_title: string;
  hero_subtitle: string;
  support_phone: string;
  telegram_url: string;
  payment_instructions: string;
};
const INITIAL_SETTINGS_FORM: SiteSettingsForm = {
  announcement_banner: "",
  hero_title: "",
  hero_subtitle: "",
  support_phone: "",
  telegram_url: "",
  payment_instructions: "",
};

type AdminOrderRecord = Pick<
  OrderRow,
  | "id"
  | "order_ref"
  | "lottery_id"
  | "customer_name"
  | "customer_phone"
  | "payment_method"
  | "transaction_ref"
  | "receipt_url"
  | "total_amount"
  | "agent_code"
  | "status"
  | "rejection_reason"
  | "created_at"
>;
type AdminOrder = AdminOrderRecord & {
  lottery_title: string;
  ticket_numbers: string[];
};

type AdminTicket = Pick<
  TicketRow,
  "id" | "order_id" | "lottery_id" | "ticket_number" | "status"
>;
type AdminLottery = Pick<
  LotteryRow,
  | "id"
  | "title"
  | "prize_title"
  | "second_prize"
  | "ticket_price"
  | "total_tickets"
  | "prefix"
  | "status"
  | "draw_date"
  | "draw_time"
  | "winning_ticket"
  | "live_url"
  | "max_tickets_per_order"
  | "winner_ticket_number"
  | "winner_order_ref"
  | "winner_phone_masked"
  | "winner_video_url"
  | "drawn_at"
  | "draw_method"
  | "prize_delivered"
  | "prize_delivered_at"
  | "is_featured"
  | "is_archived"
  | "is_urgent"
  | "urgency_mode"
  | "created_at"
> & {
  active_tickets: number;
  pending_tickets: number;
};

type AdminLotteryRecord = Omit<
  AdminLottery,
  "active_tickets" | "pending_tickets"
>;
type AdminAuthState = "checking" | "locked" | "unlocked";
type AdminWinner = {
  id: number | string;
  phone_masked: string;
  prize_amount: number;
  round_name: string | null;
  paid: boolean;
  won_at: string;
};
type WinnerForm = {
  phone: string;
  prizeAmount: string;
  roundName: string;
  paid: boolean;
  wonAt: string;
};
const INITIAL_LOTTERY_FORM: NewLotteryForm = {
  title: "",
  prizeTitle: "",
  secondPrize: "",
  ticketPrice: "",
  totalTickets: "",
  durationDays: "",
  drawTime: "",
  liveUrl: "",
  maxTicketsPerOrder: "",
  status: "open",
  urgencyMode: "auto",
  isFeatured: false,
};

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The request could not be completed. Please try again.";
}

function normalizeStatus(status: string) {
  return status.toLowerCase();
}

function normalizeLotteryStatus(status: string): LotteryStatus {
  switch (normalizeStatus(status)) {
    case "draft":
      return "draft";
    case "paused":
      return "paused";
    case "sold_out":
      return "sold_out";
    case "completed":
    case "closed":
    case "drawn":
      return "completed";
    default:
      return "open";
  }
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function drawDateFromDurationDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

function durationDaysFromDrawDate(drawDate: string) {
  const target = new Date(`${drawDate}T00:00:00`).getTime();
  if (Number.isNaN(target)) return "";
  const days = Math.ceil((target - Date.now()) / 86_400_000);
  return String(Math.max(days, 1));
}

function urgencyModeOf(lottery: AdminLottery): UrgencyMode {
  const mode = lottery.urgency_mode;
  if (mode === "urgent" || mode === "normal" || mode === "auto") return mode;
  return lottery.is_urgent ? "urgent" : "auto";
}

function isLotteryUrgentNow(lottery: AdminLottery) {
  const mode = urgencyModeOf(lottery);
  if (mode === "urgent") return true;
  if (mode === "normal") return false;
  const target = new Date(`${lottery.draw_date}T00:00:00`).getTime();
  if (Number.isNaN(target)) return false;
  const remaining = target - Date.now();
  return remaining > 0 && remaining < DAY_MS;
}

function toDateTimeLocalValue(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatWonAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

function formatCurrency(value: number) {
  return `${value.toLocaleString()} ETB`;
}

function formatPaymentMethod(method: string) {
  const normalized = normalizeStatus(method);
  if (normalized === "cbe") return "CBE";
  if (normalized === "telebirr") return "Telebirr";
  return method;
}

function statusClasses(status: string) {
  switch (normalizeStatus(status)) {
    case "approved":
    case "active":
    case "open":
      return "bg-emerald-50 text-emerald-800";
    case "rejected":
      return "bg-rose-50 text-rose-700";
    case "completed":
    case "closed":
    case "drawn":
      return "bg-slate-100 text-slate-700";
    case "sold_out":
      return "bg-purple-50 text-purple-700";
    case "paused":
      return "bg-amber-50 text-amber-800";
    case "draft":
      return "bg-gray-100 text-gray-600";
    default:
      return "bg-amber-50 text-amber-800";
  }
}

function csvEscape(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  // Prefix a BOM so Excel renders the Amharic headers correctly.
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <article className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold tracking-tight ${tone}`}>
        {value}
      </p>
    </article>
  );
}

export default function AdminPage() {
  const [authState, setAuthState] = useState<AdminAuthState>("checking");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>("orders");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("pending");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [lotteries, setLotteries] = useState<AdminLottery[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyLotteryId, setBusyLotteryId] = useState<string | null>(null);
  const [newLottery, setNewLottery] =
    useState<NewLotteryForm>(INITIAL_LOTTERY_FORM);
  const [creatingLottery, setCreatingLottery] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<AdminOrder | null>(null);
  const [editTarget, setEditTarget] = useState<AdminLottery | null>(null);
  const [editForm, setEditForm] = useState<EditLotteryForm | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [drawTarget, setDrawTarget] = useState<AdminLottery | null>(null);
  const [drawMode, setDrawMode] = useState<"random" | "manual">("random");
  const [drawManualTicket, setDrawManualTicket] = useState("");
  const [drawVideoUrl, setDrawVideoUrl] = useState("");
  const [drawSubmitting, setDrawSubmitting] = useState(false);
  const [drawError, setDrawError] = useState("");
  const [winnerVideoDrafts, setWinnerVideoDrafts] = useState<
    Record<string, string>
  >({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {},
  );
  const [exportLotteryId, setExportLotteryId] = useState("");
  const [settings, setSettings] =
    useState<SiteSettingsForm>(INITIAL_SETTINGS_FORM);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [winners, setWinners] = useState<AdminWinner[]>([]);
  const [loadingWinners, setLoadingWinners] = useState(false);
  const [winnerEditTarget, setWinnerEditTarget] = useState<AdminWinner | null>(
    null,
  );
  const [winnerForm, setWinnerForm] = useState<WinnerForm | null>(null);
  const [savingWinner, setSavingWinner] = useState(false);
  const [busyWinnerId, setBusyWinnerId] = useState<string | null>(null);
  const toastSequence = useRef(0);

  const showToast = useCallback((message: string, tone: Toast["tone"]) => {
    toastSequence.current += 1;
    setToast({ id: toastSequence.current, message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      try {
        const response = await fetch("/api/admin/auth", { cache: "no-store" });
        const result = (await response.json()) as {
          authenticated?: boolean;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Could not check the admin session.");
        }
        if (!cancelled) {
          setAuthState(result.authenticated ? "unlocked" : "locked");
        }
      } catch (error) {
        if (cancelled) return;
        setAuthState("locked");
        setLoginError(getErrorMessage(error));
      }
    }

    void checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshDashboard = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setLoadError("");
      try {
        const response = await fetch("/api/admin/data", {
          cache: "no-store",
        });
        const result = (await response.json()) as {
          error?: string;
          orders?: AdminOrderRecord[];
          tickets?: AdminTicket[];
          lotteries?: AdminLotteryRecord[];
        };
        if (response.status === 401) {
          setAuthState("locked");
          throw new Error("Admin session expired. Sign in again.");
        }
        if (!response.ok || !result.orders || !result.tickets || !result.lotteries) {
          throw new Error(result.error ?? "Could not load admin dashboard data.");
        }
        const { orders: orderRows, tickets: ticketRows, lotteries: lotteryRows } =
          result;
        const ticketsByOrder = new Map<string, string[]>();
        const ticketCountsByLottery = new Map<
          string,
          { active: number; pending: number }
        >();

        for (const ticket of ticketRows) {
          const orderKey = String(ticket.order_id);
          const orderTickets = ticketsByOrder.get(orderKey) ?? [];
          orderTickets.push(ticket.ticket_number);
          ticketsByOrder.set(orderKey, orderTickets);

          const lotteryKey = String(ticket.lottery_id);
          const counts = ticketCountsByLottery.get(lotteryKey) ?? {
            active: 0,
            pending: 0,
          };
          if (normalizeStatus(ticket.status) === "active") counts.active += 1;
          if (normalizeStatus(ticket.status) === "pending") counts.pending += 1;
          ticketCountsByLottery.set(lotteryKey, counts);
        }

        const lotteryTitles = new Map(
          lotteryRows.map((lottery) => [
            String(lottery.id),
            lottery.title,
          ]),
        );
        setOrders(
          orderRows.map((order) => ({
            ...order,
            lottery_title:
              lotteryTitles.get(String(order.lottery_id)) ??
              `Lottery ${order.lottery_id}`,
            ticket_numbers: ticketsByOrder.get(String(order.id)) ?? [],
          })),
        );
        setTickets(ticketRows);
        setLotteries(
          lotteryRows.map((lottery) => {
            const counts =
              ticketCountsByLottery.get(String(lottery.id)) ?? {
                active: 0,
                pending: 0,
              };
            return {
              ...lottery,
              active_tickets: counts.active,
              pending_tickets: counts.pending,
            };
          }),
        );
        return true;
      } catch (error) {
        setLoadError(getErrorMessage(error));
        return false;
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (authState !== "unlocked") return;
    const timeout = window.setTimeout(() => {
      void refreshDashboard();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [authState, refreshDashboard]);

  const loadWinners = useCallback(async () => {
    setLoadingWinners(true);
    try {
      const response = await fetch("/api/admin/winners", { cache: "no-store" });
      const result = (await response.json()) as {
        winners?: AdminWinner[];
        error?: string;
      };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok || !result.winners) {
        throw new Error(result.error ?? "Could not load recent winners.");
      }
      setWinners(result.winners);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setLoadingWinners(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (authState !== "unlocked" || activeTab !== "winners") return;
    const timeout = window.setTimeout(() => {
      void loadWinners();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [authState, activeTab, loadWinners]);

  const loadSiteSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const response = await fetch("/api/admin/settings", {
        cache: "no-store",
      });
      const result = (await response.json()) as {
        settings?: SiteSettings;
        error?: string;
      };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok || !result.settings) {
        throw new Error(result.error ?? "Could not load site settings.");
      }
      const loaded = result.settings;
      setSettings({
        announcement_banner: loaded.announcement_banner,
        hero_title: loaded.hero_title,
        hero_subtitle: loaded.hero_subtitle,
        support_phone: loaded.support_phone,
        telegram_url: loaded.telegram_url,
        payment_instructions: loaded.payment_instructions,
      });
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setLoadingSettings(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (authState !== "unlocked" || activeTab !== "settings") return;
    const timeout = window.setTimeout(() => {
      void loadSiteSettings();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [authState, activeTab, loadSiteSettings]);

  async function saveSiteSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingSettings(true);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save site settings.");
      }
      showToast("Site settings saved.", "success");
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setSavingSettings(false);
    }
  }

  const pendingOrders = orders.filter(
    (order) => normalizeStatus(order.status) === "pending",
  ).length;
  const approvedRevenue = orders
    .filter((order) => normalizeStatus(order.status) === "approved")
    .reduce((total, order) => total + order.total_amount, 0);
  const activeTickets = tickets.filter(
    (ticket) => normalizeStatus(ticket.status) === "active",
  ).length;
  const openLotteries = lotteries.filter((lottery) =>
    ["open", "active"].includes(normalizeStatus(lottery.status)),
  ).length;

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesStatus =
        orderFilter === "all" ||
        normalizeStatus(order.status) === orderFilter;
      const matchesSearch =
        !query ||
        order.order_ref.toLowerCase().includes(query) ||
        order.customer_phone.toLowerCase().includes(query) ||
        order.transaction_ref.toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [orderFilter, orders, search]);

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLoginSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = (await response.json()) as {
        authenticated?: boolean;
        error?: string;
      };
      if (!response.ok || !result.authenticated) {
        throw new Error(result.error ?? "Admin sign in failed.");
      }
      setAuthState("unlocked");
      setPassword("");
    } catch (error) {
      setLoginError(getErrorMessage(error));
    } finally {
      setLoginSubmitting(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    try {
      const response = await fetch("/api/admin/auth", { method: "DELETE" });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not sign out.");
      }
      setAuthState("locked");
      setOrders([]);
      setTickets([]);
      setLotteries([]);
      setLoginError("");
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setLoggingOut(false);
    }
  }

  async function updateOrderStatus(
    order: AdminOrder,
    action: "approve" | "reject",
    rejectionReason?: string,
  ) {
    const orderId = String(order.id);
    setBusyOrderId(orderId);
    try {
      const response = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          action,
          rejectionReason: action === "reject" ? rejectionReason ?? "" : null,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update order status.");
      }

      showToast(
        action === "approve"
          ? `${order.order_ref} approved and tickets activated.`
          : `${order.order_ref} rejected and ticket numbers released.`,
        "success",
      );
      if (action === "reject") {
        setRejectReasons((reasons) => {
          const next = { ...reasons };
          delete next[orderId];
          return next;
        });
      }
      await refreshDashboard(false);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
      await refreshDashboard(false);
    } finally {
      setBusyOrderId(null);
    }
  }

  async function createLottery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ticketPrice = Number(newLottery.ticketPrice);
    const totalTickets = Number(newLottery.totalTickets);
    const secondPrize = newLottery.secondPrize.trim()
      ? Number(newLottery.secondPrize)
      : null;
    const maxTicketsPerOrder = newLottery.maxTicketsPerOrder.trim()
      ? Number(newLottery.maxTicketsPerOrder)
      : null;
    const durationDays = Number(newLottery.durationDays);

    if (
      !Number.isFinite(ticketPrice) ||
      ticketPrice <= 0 ||
      !Number.isInteger(totalTickets) ||
      totalTickets <= 0 ||
      !Number.isInteger(durationDays) ||
      durationDays <= 0 ||
      (secondPrize !== null &&
        (!Number.isFinite(secondPrize) || secondPrize < 0)) ||
      (maxTicketsPerOrder !== null &&
        (!Number.isInteger(maxTicketsPerOrder) || maxTicketsPerOrder <= 0))
    ) {
      showToast(
        "Enter valid ticket, total, duration-in-days, second-prize, and per-order limit amounts.",
        "error",
      );
      return;
    }

    setCreatingLottery(true);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title: newLottery.title,
          prizeTitle: newLottery.prizeTitle,
          secondPrize,
          ticketPrice,
          totalTickets,
          drawDate: drawDateFromDurationDays(durationDays),
          drawTime: newLottery.drawTime,
          liveUrl: newLottery.liveUrl,
          maxTicketsPerOrder,
          status: newLottery.status,
          urgencyMode: newLottery.urgencyMode,
          isFeatured: newLottery.isFeatured,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not create lottery.");
      }

      setNewLottery({ ...INITIAL_LOTTERY_FORM });
      showToast("Lottery created.", "success");
      await refreshDashboard(false);
    } catch (error) {
      showToast(`Could not create lottery: ${getErrorMessage(error)}`, "error");
    } finally {
      setCreatingLottery(false);
    }
  }

  async function deleteLottery(lottery: AdminLottery) {
    if (
      !window.confirm(
        `Delete "${lottery.title}" permanently? Any linked orders and tickets will also be removed. This cannot be undone.`,
      )
    ) {
      return;
    }

    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotteryId: lottery.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not delete lottery.");
      }
      showToast(`${lottery.title} deleted.`, "success");
      await refreshDashboard(false);
    } catch (error) {
      showToast(`Could not delete ${lottery.title}: ${getErrorMessage(error)}`, "error");
    } finally {
      setBusyLotteryId(null);
    }
  }

  async function toggleFeatured(lottery: AdminLottery) {
    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "feature",
          lotteryId: lottery.id,
          featured: !lottery.is_featured,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(
          result.error ?? "Could not update the featured lottery.",
        );
      }

      showToast(
        lottery.is_featured
          ? `${lottery.title} removed from the homepage hero.`
          : `${lottery.title} is now featured on the homepage.`,
        "success",
      );
      await refreshDashboard(false);
    } catch (error) {
      showToast(
        `Could not update ${lottery.title}: ${getErrorMessage(error)}`,
        "error",
      );
    } finally {
      setBusyLotteryId(null);
    }
  }

  async function setLotteryUrgency(lottery: AdminLottery, mode: UrgencyMode) {
    if (urgencyModeOf(lottery) === mode) return;
    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          lotteryId: lottery.id,
          urgencyMode: mode,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update urgency mode.");
      }
      showToast(
        mode === "urgent"
          ? `${lottery.title} will show the red urgent card.`
          : mode === "normal"
            ? `${lottery.title} urgency cleared.`
            : `${lottery.title} set to auto urgency.`,
        "success",
      );
      await refreshDashboard(false);
    } catch (error) {
      showToast(
        `Could not update ${lottery.title}: ${getErrorMessage(error)}`,
        "error",
      );
    } finally {
      setBusyLotteryId(null);
    }
  }

  function isLotteryDrawn(lottery: AdminLottery) {
    return (
      lottery.winner_ticket_number !== null ||
      lottery.winning_ticket !== null ||
      lottery.drawn_at !== null
    );
  }

  function openDrawModal(lottery: AdminLottery) {
    setDrawTarget(lottery);
    setDrawMode("random");
    setDrawManualTicket("");
    setDrawVideoUrl(lottery.winner_video_url ?? "");
    setDrawError("");
  }

  async function submitDraw() {
    if (!drawTarget) return;
    if (drawMode === "manual" && !drawManualTicket.trim()) {
      setDrawError("ለማንዋላ ዕጣ ቲኬት ቁጥሩን ያስገቡ። (Enter the winning ticket number.)");
      return;
    }
    setDrawSubmitting(true);
    setDrawError("");
    try {
      const response = await fetch("/api/admin/lotteries/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lotteryId: drawTarget.id,
          mode: drawMode,
          manualTicketNumber:
            drawMode === "manual" ? drawManualTicket.trim() : undefined,
          videoUrl: drawVideoUrl,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        winnerTicketNumber?: string;
        drawMethod?: string;
        eligibleCount?: number;
      };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not draw the lottery.");
      }
      showToast(
        `አሸናፊ ተወስኗል፦ ቲኬት ${result.winnerTicketNumber ?? ""} (${result.drawMethod === "manual" ? "manual" : "random"}). Winner locked.`,
        "success",
      );
      setDrawTarget(null);
      await refreshDashboard(false);
    } catch (error) {
      setDrawError(getErrorMessage(error));
    } finally {
      setDrawSubmitting(false);
    }
  }

  async function saveWinnerVideo(lottery: AdminLottery) {
    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries/draw", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lotteryId: lottery.id,
          winnerVideoUrl: winnerVideoDrafts[id] ?? "",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save the video link.");
      }
      showToast("Winner video link saved.", "success");
      await refreshDashboard(false);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyLotteryId(null);
    }
  }

  async function togglePrizeDelivered(lottery: AdminLottery) {
    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries/draw", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lotteryId: lottery.id,
          prizeDelivered: !lottery.prize_delivered,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update prize delivery.");
      }
      showToast(
        lottery.prize_delivered
          ? "Prize marked as not delivered."
          : "ሽልማት ተሰጥቷል — prize marked as delivered.",
        "success",
      );
      await refreshDashboard(false);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyLotteryId(null);
    }
  }

  function openEditLottery(lottery: AdminLottery) {
    setEditTarget(lottery);
    setEditForm({
      title: lottery.title,
      prizeTitle: lottery.prize_title ?? "",
      secondPrize: lottery.second_prize === null ? "" : String(lottery.second_prize),
      ticketPrice: String(lottery.ticket_price),
      totalTickets: String(lottery.total_tickets),
      prefix: lottery.prefix ?? "",
      durationDays: durationDaysFromDrawDate(lottery.draw_date),
      drawTime: lottery.draw_time ?? "",
      liveUrl: lottery.live_url ?? "",
      maxTicketsPerOrder:
        lottery.max_tickets_per_order === null
          ? ""
          : String(lottery.max_tickets_per_order),
      status: normalizeLotteryStatus(lottery.status),
      winningTicket: lottery.winning_ticket ?? "",
      urgencyMode: urgencyModeOf(lottery),
      isFeatured: lottery.is_featured,
    });
  }

  function updateEditForm<Field extends keyof EditLotteryForm>(
    field: Field,
    value: EditLotteryForm[Field],
  ) {
    setEditForm((form) => (form ? { ...form, [field]: value } : form));
  }

  async function saveEditedLottery() {
    if (!editTarget || !editForm) return;
    const ticketPrice = Number(editForm.ticketPrice);
    const totalTickets = Number(editForm.totalTickets);
    const secondPrize = editForm.secondPrize.trim()
      ? Number(editForm.secondPrize)
      : null;
    const maxTicketsPerOrder = editForm.maxTicketsPerOrder.trim()
      ? Number(editForm.maxTicketsPerOrder)
      : null;
    const durationDays = Number(editForm.durationDays);

    if (
      !editForm.title.trim() ||
      !editForm.prizeTitle.trim() ||
      !Number.isInteger(durationDays) ||
      durationDays <= 0 ||
      !Number.isFinite(ticketPrice) ||
      ticketPrice <= 0 ||
      !Number.isInteger(totalTickets) ||
      totalTickets <= 0 ||
      (secondPrize !== null &&
        (!Number.isFinite(secondPrize) || secondPrize < 0)) ||
      (maxTicketsPerOrder !== null &&
        (!Number.isInteger(maxTicketsPerOrder) || maxTicketsPerOrder <= 0))
    ) {
      showToast("Enter valid lottery details before saving.", "error");
      return;
    }
    if (totalTickets < editTarget.active_tickets + editTarget.pending_tickets) {
      showToast(
        `Total tickets cannot be lower than the ${editTarget.active_tickets + editTarget.pending_tickets} already sold or pending.`,
        "error",
      );
      return;
    }

    setSavingEdit(true);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          lotteryId: editTarget.id,
          title: editForm.title,
          prizeTitle: editForm.prizeTitle,
          secondPrize,
          ticketPrice,
          totalTickets,
          prefix: editForm.prefix,
          drawDate: drawDateFromDurationDays(durationDays),
          drawTime: editForm.drawTime,
          liveUrl: editForm.liveUrl,
          maxTicketsPerOrder,
          status: editForm.status,
          winningTicket: editForm.winningTicket,
          urgencyMode: editForm.urgencyMode,
          isFeatured: editForm.isFeatured,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update lottery.");
      }
      showToast(`${editForm.title} updated.`, "success");
      setEditTarget(null);
      setEditForm(null);
      await refreshDashboard(false);
    } catch (error) {
      showToast(`Could not update lottery: ${getErrorMessage(error)}`, "error");
    } finally {
      setSavingEdit(false);
    }
  }

  function exportLotteryCsv(kind: "admin" | "public") {
    const lottery = lotteries.find(
      (item) => String(item.id) === exportLotteryId,
    );
    if (!lottery) {
      showToast("Select a lottery to export.", "error");
      return;
    }
    const acceptedOrders = orders.filter(
      (order) =>
        String(order.lottery_id) === String(lottery.id) &&
        normalizeStatus(order.status) === "approved",
    );
    if (acceptedOrders.length === 0) {
      showToast("No accepted orders to export for that lottery.", "error");
      return;
    }

    const header =
      kind === "admin"
        ? ["Ticket numbers", "Order ref", "Phone", "Amount", "Created"]
        : ["Ticket numbers", "Order ref", "Phone (masked)"];
    const rows: string[][] = [header];
    for (const order of acceptedOrders) {
      const tickets = order.ticket_numbers.join(" ");
      if (kind === "admin") {
        rows.push([
          tickets,
          order.order_ref,
          order.customer_phone,
          String(order.total_amount),
          order.created_at,
        ]);
      } else {
        rows.push([
          tickets,
          order.order_ref,
          maskEthiopianPhone(order.customer_phone),
        ]);
      }
    }

    const safeTitle = lottery.title.replace(/[^\w-]+/g, "-").toLowerCase();
    const filename = `${safeTitle}-${kind === "admin" ? "admin" : "participants"}.csv`;
    downloadCsv(filename, rows);
    showToast(
      kind === "admin"
        ? `Exported ${acceptedOrders.length} accepted orders (admin).`
        : `Exported ${acceptedOrders.length} participants (masked).`,
      "success",
    );
  }

  function openCreateWinner() {
    setWinnerEditTarget(null);
    setWinnerForm({
      phone: "",
      prizeAmount: "",
      roundName: "",
      paid: false,
      wonAt: toDateTimeLocalValue(new Date()),
    });
  }

  function openEditWinner(winner: AdminWinner) {
    setWinnerEditTarget(winner);
    setWinnerForm({
      phone: winner.phone_masked,
      prizeAmount: String(winner.prize_amount),
      roundName: winner.round_name ?? "",
      paid: winner.paid,
      wonAt: toDateTimeLocalValue(winner.won_at),
    });
  }

  function updateWinnerForm<Field extends keyof WinnerForm>(
    field: Field,
    value: WinnerForm[Field],
  ) {
    setWinnerForm((form) => (form ? { ...form, [field]: value } : form));
  }

  async function saveWinner() {
    if (!winnerForm) return;
    const prizeAmount = Number(winnerForm.prizeAmount);
    if (!winnerForm.phone.trim() || !Number.isFinite(prizeAmount) || prizeAmount < 0) {
      showToast("Enter a valid phone number and prize amount.", "error");
      return;
    }
    const wonAt = winnerForm.wonAt
      ? new Date(winnerForm.wonAt).toISOString()
      : undefined;
    if (winnerForm.wonAt && Number.isNaN(new Date(winnerForm.wonAt).getTime())) {
      showToast("Enter a valid date/time.", "error");
      return;
    }

    setSavingWinner(true);
    try {
      const response = await fetch("/api/admin/winners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: winnerEditTarget ? "update" : "create",
          winnerId: winnerEditTarget?.id,
          phone: winnerForm.phone,
          prizeAmount,
          roundName: winnerForm.roundName,
          paid: winnerForm.paid,
          wonAt,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not save winner.");
      }
      showToast(
        winnerEditTarget ? "Winner updated." : "Winner added.",
        "success",
      );
      setWinnerEditTarget(null);
      setWinnerForm(null);
      await loadWinners();
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setSavingWinner(false);
    }
  }

  async function toggleWinnerPaid(winner: AdminWinner) {
    const id = String(winner.id);
    setBusyWinnerId(id);
    try {
      const response = await fetch("/api/admin/winners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "togglePaid",
          winnerId: winner.id,
          paid: !winner.paid,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update paid status.");
      }
      showToast(
        winner.paid ? "Marked as unpaid." : "✓ ተከፍሏል — marked as paid.",
        "success",
      );
      await loadWinners();
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyWinnerId(null);
    }
  }

  async function deleteWinner(winner: AdminWinner) {
    if (!window.confirm(`Delete winner ${winner.phone_masked}?`)) return;
    const id = String(winner.id);
    setBusyWinnerId(id);
    try {
      const response = await fetch("/api/admin/winners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", winnerId: winner.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 401) {
        setAuthState("locked");
        throw new Error("Admin session expired. Sign in again.");
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not delete winner.");
      }
      showToast("Winner deleted.", "success");
      await loadWinners();
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyWinnerId(null);
    }
  }

  async function quickSetLotteryStatus(lottery: AdminLottery, status: LotteryStatus) {
    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          lotteryId: lottery.id,
          status,
          winningTicket: lottery.winning_ticket ?? "",
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not update lottery status.");
      }
      showToast(`${lottery.title} status updated.`, "success");
      await refreshDashboard(false);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyLotteryId(null);
    }
  }

  if (authState === "checking") {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
          Checking admin session...
        </p>
      </main>
    );
  }

  if (authState === "locked") {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10">
        <section className="w-full rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200 sm:p-8">
          <div className="mb-6">
            <p className="text-sm font-semibold text-emerald-700">
              አራዳ ADMIN
            </p>
            <h1 className="mt-1 text-2xl font-bold text-gray-900">
              Admin Sign In
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              Enter the admin password to manage orders and lotteries.
            </p>
          </div>
          <form onSubmit={submitLogin} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-700">
                Password
              </span>
              <input
                autoComplete="current-password"
                required
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-xl border border-gray-200 px-3 text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            {loginError && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loginSubmitting}
              className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              {loginSubmitting ? "Signing In..." : "Sign In"}
            </button>
          </form>
          <Link
            href="/"
            className="mt-5 inline-flex text-sm font-medium text-gray-500 transition hover:text-emerald-700"
          >
            Back to Home
          </Link>
        </section>
      </main>
    );
  }

  return (
    <>
      <main className="mx-auto w-full max-w-2xl flex-1 bg-slate-50 px-3 py-4 sm:px-4 sm:py-5">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#064E3B] px-4 py-4 text-white shadow-sm sm:px-5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/arada-logo.png"
              alt="አራዳ ዲጂታል ሎተሪ logo"
              width={48}
              height={48}
              className="h-10 w-auto shrink-0 object-contain sm:h-12"
            />
            <div>
              <p className="text-xs font-semibold tracking-widest text-emerald-300">
                አራዳ DIGITAL LOTTERY
              </p>
              <h1 className="mt-1 text-xl font-bold">Admin Dashboard</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              disabled={loading}
              className="min-h-10 rounded-lg border border-white/20 px-3 text-sm font-medium text-white transition hover:bg-white/10 disabled:opacity-60"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
            >
              {loggingOut ? "Signing Out..." : "Sign Out"}
            </button>
          </div>
        </header>

        <section
          aria-label="Admin summary"
          className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <StatCard
            label="Pending Orders"
            value={pendingOrders.toLocaleString()}
            tone="text-amber-700"
          />
          <StatCard
            label="Total Approved Revenue"
            value={formatCurrency(approvedRevenue)}
            tone="text-emerald-700"
          />
          <StatCard
            label="Active Tickets"
            value={activeTickets.toLocaleString()}
            tone="text-teal-700"
          />
          <StatCard
            label="Open Lotteries"
            value={openLotteries.toLocaleString()}
            tone="text-gray-900"
          />
        </section>

        {loadError && (
          <p
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {loadError}
          </p>
        )}

        <div
          role="tablist"
          aria-label="Admin sections"
          className="mb-4 flex gap-1.5 overflow-x-auto pb-0.5"
        >
          {(
            [
              ["orders", "ትዕዛዞች (Orders)"],
              ["lotteries", "ዕጣዎች (Lotteries)"],
              ["winners", "አሸናፊዎች (Winners)"],
              ["settings", "መቼቶች (Settings)"],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition sm:text-sm ${
                activeTab === tab
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-white text-gray-600 ring-1 ring-gray-200 hover:text-emerald-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "orders" ? (
          <section
            role="tabpanel"
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
          >
            <div className="mb-4 grid gap-3 border-b border-gray-100 pb-4 lg:grid-cols-[2fr_1fr]">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {lotteries.length === 0 ? (
                  <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">
                    No lotteries yet.
                  </p>
                ) : (
                  lotteries.map((lottery) => {
                    const sold = lottery.active_tickets;
                    const remaining = Math.max(
                      lottery.total_tickets -
                        lottery.active_tickets -
                        lottery.pending_tickets,
                      0,
                    );
                    return (
                      <article
                        key={String(lottery.id)}
                        className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2"
                      >
                        <p className="truncate text-xs font-semibold text-gray-700">
                          {lottery.title}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          <span className="font-semibold text-emerald-700">
                            {sold}
                          </span>{" "}
                          / {lottery.total_tickets} sold ·{" "}
                          <span className="font-semibold text-gray-800">
                            {remaining}
                          </span>{" "}
                          left
                        </p>
                      </article>
                    );
                  })
                )}
              </div>

              <div className="rounded-xl border border-gray-200 p-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Export accepted orders (CSV)
                  </span>
                  <select
                    value={exportLotteryId}
                    onChange={(event) => setExportLotteryId(event.target.value)}
                    className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="">Select a lottery...</option>
                    {lotteries.map((lottery) => (
                      <option
                        key={String(lottery.id)}
                        value={String(lottery.id)}
                      >
                        {lottery.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!exportLotteryId}
                    onClick={() => exportLotteryCsv("admin")}
                    className="min-h-9 flex-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Admin CSV
                  </button>
                  <button
                    type="button"
                    disabled={!exportLotteryId}
                    onClick={() => exportLotteryCsv("public")}
                    className="min-h-9 flex-1 rounded-lg border border-emerald-600 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                  >
                    Public Participants CSV
                  </button>
                </div>
              </div>
            </div>

            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div
                aria-label="Filter orders by status"
                className="flex flex-wrap gap-2"
                role="group"
              >
                {(
                  ["pending", "approved", "rejected", "all"] as const
                ).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={orderFilter === filter}
                    onClick={() => setOrderFilter(filter)}
                    className={`min-h-9 rounded-full border px-3.5 text-sm font-medium capitalize transition ${
                      orderFilter === filter
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                        : "border-gray-200 text-gray-500 hover:border-gray-300"
                    }`}
                  >
                    {filter === "all" ? "All" : filter}
                  </button>
                ))}
              </div>
              <label className="block md:w-80">
                <span className="sr-only">
                  Search phone, order reference, or transaction reference
                </span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search phone, order ref, transaction ref"
                  className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                />
              </label>
            </div>

            {loading ? (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                Loading orders...
              </p>
            ) : filteredOrders.length === 0 ? (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                No orders match this filter.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const pending = normalizeStatus(order.status) === "pending";
                  const busy = busyOrderId === String(order.id);
                  return (
                    <article
                      key={String(order.id)}
                      className="rounded-2xl border border-gray-200 p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-all font-mono text-sm font-bold text-gray-900">
                            {order.order_ref}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-gray-800">
                            {order.customer_name}
                          </p>
                          <a
                            href={`tel:${order.customer_phone}`}
                            className="text-sm text-gray-500 hover:text-emerald-700"
                          >
                            {order.customer_phone}
                          </a>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClasses(order.status)}`}
                        >
                          {order.status}
                        </span>
                      </div>

                      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                        <p>
                          <span className="block text-xs text-gray-500">
                            Lottery
                          </span>
                          <span className="font-medium text-gray-800">
                            {order.lottery_title}
                          </span>
                        </p>
                        <p>
                          <span className="block text-xs text-gray-500">
                            Total
                          </span>
                          <span className="font-semibold text-gray-900">
                            {formatCurrency(order.total_amount)}
                          </span>
                        </p>
                        <p>
                          <span className="block text-xs text-gray-500">
                            Payment method
                          </span>
                          <span className="font-medium text-gray-800">
                            {formatPaymentMethod(order.payment_method)}
                          </span>
                        </p>
                        <p className="break-all">
                          <span className="block text-xs text-gray-500">
                            Transaction reference
                          </span>
                          <span className="font-mono text-xs text-gray-800">
                            {order.transaction_ref || "—"}
                          </span>
                        </p>
                        <p>
                          <span className="block text-xs text-gray-500">
                            Agent code
                          </span>
                          <span className="font-medium text-gray-800">
                            {order.agent_code || "—"}
                          </span>
                        </p>
                        <p>
                          <span className="block text-xs text-gray-500">
                            Submitted
                          </span>
                          <span className="font-medium text-gray-800">
                            {formatDate(order.created_at)}
                          </span>
                        </p>
                      </div>

                      <div className="mt-4">
                        <p className="mb-2 text-xs font-medium text-gray-500">
                          Ticket numbers
                        </p>
                        {order.ticket_numbers.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {order.ticket_numbers.map((ticketNumber) => (
                              <span
                                key={ticketNumber}
                                className="rounded-md bg-teal-50 px-2 py-1 font-mono text-xs font-semibold text-teal-800"
                              >
                                {ticketNumber}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">
                            No linked tickets
                          </span>
                        )}
                      </div>

                      {order.receipt_url && (
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(order)}
                          className="mt-4 inline-flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-2 text-left transition hover:border-emerald-300 hover:bg-emerald-50"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={order.receipt_url}
                            alt=""
                            className="size-12 rounded-lg object-cover"
                          />
                          <span className="text-sm font-semibold text-emerald-800">
                            View Receipt
                          </span>
                        </button>
                      )}

                      {pending && (
                        <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                          <div>
                            <label className="block">
                              <span className="mb-1.5 block text-xs font-medium text-gray-600">
                                Rejection reason (optional)
                              </span>
                              <input
                                type="text"
                                value={rejectReasons[String(order.id)] ?? ""}
                                onChange={(event) =>
                                  setRejectReasons((reasons) => ({
                                    ...reasons,
                                    [String(order.id)]: event.target.value,
                                  }))
                                }
                                placeholder="Reason shown to the customer if rejected"
                                className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                              />
                            </label>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {QUICK_REJECT_REASONS.map((reason) => (
                                <button
                                  key={reason}
                                  type="button"
                                  onClick={() =>
                                    setRejectReasons((reasons) => ({
                                      ...reasons,
                                      [String(order.id)]: reason,
                                    }))
                                  }
                                  className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
                                >
                                  {reason}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void updateOrderStatus(
                                  order,
                                  "reject",
                                  rejectReasons[String(order.id)],
                                )
                              }
                              className="min-h-10 rounded-lg border border-rose-200 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                            >
                              {busy ? "Updating..." : "Reject"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void updateOrderStatus(order, "approve")
                              }
                              className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              {busy ? "Updating..." : "Approve"}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === "lotteries" ? (
          <div role="tabpanel" className="space-y-4">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-gray-900">
                  ዕጣዎች / Lotteries
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("create-lottery")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="min-h-9 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
                >
                  + አዲስ ዕጣ
                </button>
              </div>

              {!loading && lotteries.length > 0 && (
                <div className="mt-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                    Urgent Card Selector · አስቸኳይ ቀይ ካርድ ምርጫ
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {lotteries.map((lottery) => {
                      const mode = urgencyModeOf(lottery);
                      const featured = lottery.is_featured;
                      const urgent = isLotteryUrgentNow(lottery);
                      const busy = busyLotteryId === String(lottery.id);
                      return (
                        <span
                          key={`sel-${String(lottery.id)}`}
                          className="inline-flex max-w-full items-center gap-1 rounded-full bg-white py-1 pr-1 pl-2.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                        >
                          <span className="max-w-24 truncate">
                            {lottery.title}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleFeatured(lottery)}
                            title="Featured / ዋናው ካርድ"
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold transition disabled:opacity-50 ${
                              featured
                                ? "bg-amber-400 text-amber-950"
                                : "bg-slate-100 text-slate-500 hover:bg-amber-100 hover:text-amber-800"
                            }`}
                          >
                            ★
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void setLotteryUrgency(
                                lottery,
                                urgent || mode === "urgent"
                                  ? "normal"
                                  : "urgent",
                              )
                            }
                            title="Urgent / Red card"
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold transition disabled:opacity-50 ${
                              urgent
                                ? "bg-red-500 text-white"
                                : "bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-700"
                            }`}
                          >
                            🚨
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              {loading ? (
                <p className="mt-4 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  Loading lotteries...
                </p>
              ) : lotteries.length === 0 ? (
                <p className="mt-4 rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                  No lotteries have been created.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {lotteries.map((lottery) => {
                    const busy = busyLotteryId === String(lottery.id);
                    const urgentNow = isLotteryUrgentNow(lottery);
                    return (
                      <article
                        key={String(lottery.id)}
                        className="rounded-2xl border border-gray-200 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="font-semibold text-gray-900">
                              {lottery.title}
                            </h3>
                            <p className="mt-0.5 text-sm text-gray-500">
                              {lottery.prize_title}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void toggleFeatured(lottery)}
                              className={`min-h-8 rounded-full px-3 text-xs font-semibold transition disabled:opacity-60 ${
                                lottery.is_featured
                                  ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
                                  : "bg-gray-100 text-gray-600 ring-1 ring-gray-200 hover:bg-amber-50 hover:text-amber-700"
                              }`}
                            >
                              {lottery.is_featured
                                ? "★ ትልቁ ዕጣ (Featured)"
                                : "☆ ትልቁ ዕጣ አድርግ"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditLottery(lottery)}
                              className="min-h-8 rounded-full bg-white px-3 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-50 disabled:opacity-60"
                            >
                              አርትዕ (Edit)
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void setLotteryUrgency(
                                  lottery,
                                  urgencyModeOf(lottery) === "urgent"
                                    ? "auto"
                                    : "urgent",
                                )
                              }
                              className={`min-h-8 rounded-full px-3 text-xs font-semibold transition disabled:opacity-60 ${
                                urgentNow
                                  ? "bg-red-100 text-red-700 ring-1 ring-red-300 hover:bg-red-200"
                                  : "bg-gray-100 text-gray-600 ring-1 ring-gray-200 hover:bg-red-50 hover:text-red-700"
                              }`}
                            >
                              {urgentNow ? "🚨 ቀይ ካርድ" : "🚨 Urgent"}
                            </button>
                            {urgentNow && (
                              <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-300">
                                ዛሬ ይወጣል
                              </span>
                            )}
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClasses(lottery.status)}`}
                            >
                              {lottery.status}
                            </span>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
                          <span>
                            Tickets sold: {lottery.active_tickets} /{" "}
                            {lottery.total_tickets}
                          </span>
                          <span>
                            Pending holds: {lottery.pending_tickets}
                          </span>
                          <span>
                            Price: {formatCurrency(lottery.ticket_price)}
                          </span>
                          <span>Draw: {lottery.draw_date}</span>
                        </div>

                        {!isLotteryDrawn(lottery) && (
                          <div className="mt-3 max-w-md">
                            <p className="mb-1.5 text-xs font-medium text-gray-500">
                              የሚቆይበት ጊዜ / Time remaining
                            </p>
                            <CountdownTimer
                              drawDate={lottery.draw_date}
                              drawTime={lottery.draw_time}
                              tone="light"
                            />
                          </div>
                        )}

                        {isLotteryDrawn(lottery) ? (
                          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-extrabold text-emerald-900">
                                🏆 አሸናፊ ተቆልፏል · Winner locked
                              </p>
                              <span className="rounded-full bg-emerald-700 px-3 py-1 font-mono text-sm font-extrabold text-white">
                                #{lottery.winner_ticket_number ?? lottery.winning_ticket}
                              </span>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-700">
                              {lottery.winner_phone_masked && (
                                <span>
                                  ስልክ: {lottery.winner_phone_masked}
                                </span>
                              )}
                              {lottery.winner_order_ref && (
                                <span className="font-mono">
                                  {lottery.winner_order_ref}
                                </span>
                              )}
                              {lottery.draw_method && (
                                <span>
                                  ዘዴ:{" "}
                                  {lottery.draw_method === "manual"
                                    ? "Manual entry"
                                    : "Auto random"}
                                </span>
                              )}
                              {lottery.drawn_at && (
                                <span>{formatDate(lottery.drawn_at)}</span>
                              )}
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                              <label className="block">
                                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                                  Winner video / proof URL
                                </span>
                                <input
                                  type="url"
                                  placeholder="https://t.me/... or https://youtube.com/..."
                                  value={
                                    winnerVideoDrafts[String(lottery.id)] ??
                                    lottery.winner_video_url ??
                                    ""
                                  }
                                  onChange={(event) =>
                                    setWinnerVideoDrafts((drafts) => ({
                                      ...drafts,
                                      [String(lottery.id)]: event.target.value,
                                    }))
                                  }
                                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                                />
                              </label>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void saveWinnerVideo(lottery)}
                                  className="min-h-10 rounded-lg border border-emerald-600 px-4 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60"
                                >
                                  {busy ? "Saving..." : "Save video"}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void togglePrizeDelivered(lottery)
                                  }
                                  className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-60 ${
                                    lottery.prize_delivered
                                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                      : "border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                                  }`}
                                >
                                  {lottery.prize_delivered
                                    ? "✓ ሽልማት ተሰጥቷል"
                                    : "ሽልማት ተሰጥቷል"}
                                </button>
                              </div>
                            </div>
                            {lottery.prize_delivered && (
                              <p className="mt-2 text-xs font-medium text-emerald-700">
                                Prize delivered
                                {lottery.prize_delivered_at
                                  ? ` on ${formatDate(lottery.prize_delivered_at)}`
                                  : ""}
                                .
                              </p>
                            )}
                          </div>
                        ) : (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy || lottery.pending_tickets > 0}
                            onClick={() => openDrawModal(lottery)}
                            className="min-h-10 rounded-lg bg-amber-400 px-4 text-sm font-extrabold text-amber-950 transition hover:bg-amber-300 disabled:opacity-60"
                          >
                            🎲 Draw Lottery
                          </button>
                          {["open", "active"].includes(
                            normalizeStatus(lottery.status),
                          ) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void quickSetLotteryStatus(lottery, "paused")
                              }
                              className="min-h-10 rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60"
                            >
                              ⏸ አቁም / Pause
                            </button>
                          )}
                          {normalizeStatus(lottery.status) === "paused" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void quickSetLotteryStatus(lottery, "open")
                              }
                              className="min-h-10 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                            >
                              ▶ Open / ክፈት አድርግ
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteLottery(lottery)}
                            className="min-h-10 rounded-lg border border-rose-200 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                          >
                            ሰርዝ (Delete)
                          </button>
                        </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section
              id="create-lottery"
              className="scroll-mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-4"
            >
              <h2 className="text-base font-semibold text-gray-900">
                አዲስ ዕጣ ፍጠር / Create New Lottery
              </h2>
              <form
                onSubmit={createLottery}
                className="mt-4 grid gap-3 sm:grid-cols-2"
              >
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    ስም / Round Name
                  </span>
                  <input
                    required
                    value={newLottery.title}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        title: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    ሽልማት / Prize title
                  </span>
                  <input
                    required
                    value={newLottery.prizeTitle}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        prizeTitle: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    ሁለተኛ ሽልማት / Second prize (ETB)
                  </span>
                  <input
                    min="0"
                    step="any"
                    type="number"
                    value={newLottery.secondPrize}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        secondPrize: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    የቲኬት ዋጋ / Ticket price (ETB)
                  </span>
                  <input
                    required
                    min="0.01"
                    step="any"
                    type="number"
                    value={newLottery.ticketPrice}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        ticketPrice: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    ጠቅላላ ቁጥሮች / Total tickets
                  </span>
                  <input
                    required
                    min="1"
                    step="1"
                    type="number"
                    value={newLottery.totalTickets}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        totalTickets: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    የሚቆይበት ቀን ብዛት / Duration in Days
                  </span>
                  <input
                    required
                    min="1"
                    step="1"
                    type="number"
                    placeholder="e.g. 5, 9, 10, 30"
                    value={newLottery.durationDays}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        durationDays: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                  {Number(newLottery.durationDays) > 0 && (
                    <span className="mt-1 block text-[11px] text-gray-500">
                      Draw date:{" "}
                      {formatDate(
                        drawDateFromDurationDays(
                          Number(newLottery.durationDays),
                        ),
                      )}
                    </span>
                  )}
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {[1, 3, 7, 15, 30].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          setNewLottery((form) => ({
                            ...form,
                            durationDays: String(days),
                          }))
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                          Number(newLottery.durationDays) === days
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                            : "border-gray-200 text-gray-500 hover:border-emerald-300 hover:text-emerald-700"
                        }`}
                      >
                        {days} ቀን
                      </button>
                    ))}
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    የዕጣ ሰዓት / Draw time (optional)
                  </span>
                  <input
                    type="time"
                    value={newLottery.drawTime}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        drawTime: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    የቀጥታ ሊንክ / Live link (optional)
                  </span>
                  <input
                    type="url"
                    placeholder="https://t.me/... or https://tiktok.com/..."
                    value={newLottery.liveUrl}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        liveUrl: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    በአንድ ትዕዛዝ ከፍተኛ ቁጥር / Max tickets per order
                  </span>
                  <input
                    min="1"
                    step="1"
                    type="number"
                    placeholder="Defaults to 10"
                    value={newLottery.maxTicketsPerOrder}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        maxTicketsPerOrder: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Status
                  </span>
                  <select
                    value={newLottery.status}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        status: event.target.value as LotteryStatus,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  >
                    {LOTTERY_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Urgency Mode / አስቸኳይ ሁነታ
                  </span>
                  <select
                    value={newLottery.urgencyMode}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        urgencyMode: event.target.value as UrgencyMode,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  >
                    {URGENCY_MODE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-2 sm:col-span-2">
                  <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={newLottery.isFeatured}
                      onChange={(event) =>
                        setNewLottery((form) => ({
                          ...form,
                          isFeatured: event.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                    <span className="text-xs font-semibold text-amber-800">
                      Featured / ትልቁ ዕጣ (ዋናው ካርድ · አንድ ብቻ)
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={creatingLottery}
                    className="min-h-11 w-full rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                  >
                    {creatingLottery ? "Creating..." : "Create Lottery"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : activeTab === "winners" ? (
          <section
            role="tabpanel"
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  የቅርብ ጊዜ አሸናፊዎች
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Winners shown on the homepage. Phone numbers are stored
                  masked (e.g. 0911****44).
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateWinner}
                className="min-h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                + Add Winner / አሸናፊ ጨምር
              </button>
            </div>

            {loadingWinners ? (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                Loading winners...
              </p>
            ) : winners.length === 0 ? (
              <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                ምንም አሸናፊ አልተመዘገበም። (No recent winners yet.)
              </p>
            ) : (
              <ul className="space-y-3">
                {winners.map((winner) => {
                  const busy = busyWinnerId === String(winner.id);
                  return (
                    <li
                      key={String(winner.id)}
                      className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 p-4"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#FACC15] text-base"
                      >
                        🏆
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-gray-900">
                          {winner.phone_masked}
                          {winner.round_name && (
                            <span className="font-medium text-gray-500">
                              {" "}
                              · {winner.round_name}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[#B45309]">
                          አሸነፈ {Number(winner.prize_amount).toLocaleString()}{" "}
                          ብር
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {formatWonAt(winner.won_at)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void toggleWinnerPaid(winner)}
                          className={`min-h-9 rounded-full px-3 text-xs font-semibold transition disabled:opacity-60 ${
                            winner.paid
                              ? "bg-emerald-600 text-white hover:bg-emerald-700"
                              : "bg-gray-100 text-gray-600 ring-1 ring-gray-200 hover:bg-gray-200"
                          }`}
                        >
                          {winner.paid ? "✓ ተከፍሏል" : "Mark paid"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openEditWinner(winner)}
                          className="min-h-9 rounded-full bg-white px-3 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-50 disabled:opacity-60"
                        >
                          አርትዕ / Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void deleteWinner(winner)}
                          className="min-h-9 rounded-full border border-rose-200 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <div role="tabpanel" className="space-y-5">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    የሳይት መቼቶች (Site Settings)
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    These values appear on the public homepage and checkout.
                    Leave a field blank to use the built-in default.
                  </p>
                </div>
                {loadingSettings && (
                  <span className="text-xs font-medium text-gray-500">
                    Loading...
                  </span>
                )}
              </div>

              <form onSubmit={saveSiteSettings} className="grid gap-4">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Announcement banner (optional)
                  </span>
                  <textarea
                    rows={2}
                    value={settings.announcement_banner}
                    onChange={(event) =>
                      setSettings((form) => ({
                        ...form,
                        announcement_banner: event.target.value,
                      }))
                    }
                    placeholder="e.g. አዲስ ዕጣ ተከፍቷል! ዛሬ ይሳተፉ።"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-gray-600">
                      Hero Title / የመነሻ ርዕስ
                    </span>
                    <input
                      value={settings.hero_title}
                      onChange={(event) =>
                        setSettings((form) => ({
                          ...form,
                          hero_title: event.target.value,
                        }))
                      }
                      placeholder="ዕድልህን ዛሬ ቁረጥ"
                      className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-gray-600">
                      Hero Subtitle / የመነሻ መግለጫ
                    </span>
                    <input
                      value={settings.hero_subtitle}
                      onChange={(event) =>
                        setSettings((form) => ({
                          ...form,
                          hero_subtitle: event.target.value,
                        }))
                      }
                      placeholder="የሚፈልጉትን ቁጥር ይምረጡና በ Telebirr ወይም በባንክ በቀላሉ ይክፈሉ"
                      className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-gray-600">
                      Support Phone / የድጋፍ ስልክ ቁጥር
                    </span>
                    <input
                      value={settings.support_phone}
                      onChange={(event) =>
                        setSettings((form) => ({
                          ...form,
                          support_phone: event.target.value,
                        }))
                      }
                      placeholder="+251958560589"
                      className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-gray-600">
                      Telegram Join Link / የቴሌግራም ሊንክ
                    </span>
                    <input
                      type="url"
                      value={settings.telegram_url}
                      onChange={(event) =>
                        setSettings((form) => ({
                          ...form,
                          telegram_url: event.target.value,
                        }))
                      }
                      placeholder="https://t.me/aradalottery"
                      className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Payment Accounts / የክፍያ ሂሳቦች (shown at checkout)
                  </span>
                  <textarea
                    rows={4}
                    value={settings.payment_instructions}
                    onChange={(event) =>
                      setSettings((form) => ({
                        ...form,
                        payment_instructions: event.target.value,
                      }))
                    }
                    placeholder="Telebirr: 0958560589 (Legesse Dessalegn). CBE: 1000723878415 (Legesse Dessalegn)."
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={loadingSettings || savingSettings}
                    onClick={() => void loadSiteSettings()}
                    className="min-h-10 rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-60"
                  >
                    Reload
                  </button>
                  <button
                    type="submit"
                    disabled={savingSettings || loadingSettings}
                    className="min-h-10 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {savingSettings ? "Saving..." : "Save settings"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      {editTarget && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setEditTarget(null);
              setEditForm(null);
            }
          }}
        >
          <section
            aria-labelledby="edit-lottery-heading"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="edit-lottery-heading"
                  className="text-lg font-semibold text-gray-900"
                >
                  አርትዕ (Edit lottery)
                </h2>
                <p className="truncate text-xs text-gray-500">
                  {editForm.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close edit lottery"
                onClick={() => {
                  setEditTarget(null);
                  setEditForm(null);
                }}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
              >
                ×
              </button>
            </div>

            <p className="mb-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">
              {editTarget.active_tickets + editTarget.pending_tickets} tickets
              already sold or pending. Total tickets cannot go below this.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Title / round name
                </span>
                <input
                  required
                  value={editForm.title}
                  onChange={(event) =>
                    updateEditForm("title", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  ሽልማት / Prize title
                </span>
                <input
                  required
                  value={editForm.prizeTitle}
                  onChange={(event) =>
                    updateEditForm("prizeTitle", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  ሁለተኛ ሽልማት / Second prize (ETB)
                </span>
                <input
                  min="0"
                  step="any"
                  type="number"
                  value={editForm.secondPrize}
                  onChange={(event) =>
                    updateEditForm("secondPrize", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  የቲኬት ዋጋ / Ticket price (ETB)
                </span>
                <input
                  required
                  min="0.01"
                  step="any"
                  type="number"
                  value={editForm.ticketPrice}
                  onChange={(event) =>
                    updateEditForm("ticketPrice", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  ጠቅላላ ቁጥሮች / Total tickets
                </span>
                <input
                  required
                  min="1"
                  step="1"
                  type="number"
                  value={editForm.totalTickets}
                  onChange={(event) =>
                    updateEditForm("totalTickets", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Prefix
                </span>
                <input
                  value={editForm.prefix}
                  onChange={(event) =>
                    updateEditForm("prefix", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Set / Reset Remaining Days (የሚቆይበት ቀን ብዛት)
                </span>
                <input
                  required
                  min="1"
                  step="1"
                  type="number"
                  placeholder="e.g. 5, 9, 10, 30"
                  value={editForm.durationDays}
                  onChange={(event) =>
                    updateEditForm("durationDays", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <span className="mt-1 block text-[11px] text-gray-500">
                  የአሁኑ ዕጣ: {editTarget.draw_date}
                  {editTarget.draw_time ? ` ${editTarget.draw_time}` : ""} ·{" "}
                  {durationDaysFromDrawDate(editTarget.draw_date)} ቀን ቀርቷል
                </span>
                {Number(editForm.durationDays) > 0 && (
                  <span className="mt-0.5 block text-[11px] text-gray-500">
                    New draw date:{" "}
                    {formatDate(
                      drawDateFromDurationDays(Number(editForm.durationDays)),
                    )}
                  </span>
                )}
                <span className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-gray-500">
                    Quick set:
                  </span>
                  {[1, 3, 7, 15, 30].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() =>
                        updateEditForm("durationDays", String(days))
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                        Number(editForm.durationDays) === days
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-gray-200 text-gray-500 hover:border-emerald-300 hover:text-emerald-700"
                      }`}
                    >
                      {days} ቀን
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      updateEditForm("durationDays", "1");
                      updateEditForm("urgencyMode", "urgent");
                    }}
                    className="rounded-full border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 transition hover:bg-red-100"
                  >
                    1 ቀን አድርግ
                  </button>
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  የዕጣ ሰዓት / Draw time (optional)
                </span>
                <input
                  type="time"
                  value={editForm.drawTime}
                  onChange={(event) =>
                    updateEditForm("drawTime", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  የቀጥታ ሊንክ / Live link (optional)
                </span>
                <input
                  type="url"
                  placeholder="https://t.me/... or https://tiktok.com/..."
                  value={editForm.liveUrl}
                  onChange={(event) =>
                    updateEditForm("liveUrl", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  በአንድ ትዕዛዝ ከፍተኛ ቁጥር / Max tickets per order
                </span>
                <input
                  min="1"
                  step="1"
                  type="number"
                  placeholder="Defaults to 10"
                  value={editForm.maxTicketsPerOrder}
                  onChange={(event) =>
                    updateEditForm("maxTicketsPerOrder", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Status
                </span>
                <select
                  value={editForm.status}
                  onChange={(event) =>
                    updateEditForm("status", event.target.value as LotteryStatus)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  {LOTTERY_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Winning ticket
                </span>
                <input
                  value={editForm.winningTicket}
                  onChange={(event) =>
                    updateEditForm("winningTicket", event.target.value)
                  }
                  placeholder="e.g. 34"
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 font-mono text-sm text-gray-800 outline-none placeholder:font-sans placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Urgency Mode / አስቸኳይ ሁነታ (red card)
                </span>
                <select
                  value={editForm.urgencyMode}
                  onChange={(event) =>
                    updateEditForm(
                      "urgencyMode",
                      event.target.value as UrgencyMode,
                    )
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  {URGENCY_MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={editForm.isFeatured}
                  onChange={(event) =>
                    updateEditForm("isFeatured", event.target.checked)
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span className="text-xs font-semibold text-amber-800">
                  Featured / ትልቁ ዕጣ (ዋናው ካርድ)
                </span>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditTarget(null);
                  setEditForm(null);
                }}
                className="min-h-11 rounded-xl border border-gray-200 px-5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void saveEditedLottery()}
                className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
            </div>
          </section>
        </div>
      )}

      {drawTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget && !drawSubmitting) {
              setDrawTarget(null);
            }
          }}
        >
          <section
            aria-labelledby="draw-lottery-heading"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="draw-lottery-heading"
                  className="text-lg font-semibold text-gray-900"
                >
                  🎲 ዕጣ ውጣ (Draw Lottery)
                </h2>
                <p className="truncate text-xs text-gray-500">
                  {drawTarget.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close draw dialog"
                disabled={drawSubmitting}
                onClick={() => setDrawTarget(null)}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-60"
              >
                ×
              </button>
            </div>

            <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                Readiness checklist
              </p>
              <ul className="space-y-1.5 text-sm">
                <li className="flex items-center gap-2">
                  <span
                    className={`inline-flex size-5 items-center justify-center rounded-full text-xs font-bold ${
                      drawTarget.pending_tickets === 0
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {drawTarget.pending_tickets === 0 ? "✓" : "!"}
                  </span>
                  <span className="text-gray-700">
                    Pending orders:{" "}
                    <strong>{drawTarget.pending_tickets}</strong>
                    {drawTarget.pending_tickets > 0 &&
                      " — accept or reject all pending orders first"}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span
                    className={`inline-flex size-5 items-center justify-center rounded-full text-xs font-bold ${
                      drawTarget.active_tickets > 0
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {drawTarget.active_tickets > 0 ? "✓" : "!"}
                  </span>
                  <span className="text-gray-700">
                    Accepted tickets:{" "}
                    <strong>{drawTarget.active_tickets}</strong>
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-flex size-5 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-600">
                    i
                  </span>
                  <span className="text-gray-700">
                    Current status:{" "}
                    <strong className="capitalize">
                      {drawTarget.status}
                    </strong>
                  </span>
                </li>
              </ul>
            </div>

            <div
              role="tablist"
              aria-label="Draw method"
              className="mb-3 grid grid-cols-2 gap-2"
            >
              {(
                [
                  ["random", "🎲 Auto Random Draw", "crypto.randomInt"],
                  ["manual", "✋ Manual Winner Entry", "Live / physical draw"],
                ] as const
              ).map(([mode, label, hint]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={drawMode === mode}
                  onClick={() => setDrawMode(mode)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    drawMode === mode
                      ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                      : "border-gray-200 text-gray-600 hover:border-gray-300"
                  }`}
                >
                  <span className="block text-sm font-bold">{label}</span>
                  <span className="mt-0.5 block text-xs opacity-75">
                    {hint}
                  </span>
                </button>
              ))}
            </div>

            {drawMode === "manual" && (
              <label className="mb-3 block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Winning ticket number
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={drawManualTicket}
                  onChange={(event) => setDrawManualTicket(event.target.value)}
                  placeholder="e.g. 34"
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 font-mono text-sm text-gray-800 outline-none placeholder:font-sans placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
            )}

            <label className="mb-3 block">
              <span className="mb-1.5 block text-xs font-medium text-gray-600">
                Video / proof URL (optional)
              </span>
              <input
                type="url"
                placeholder="https://t.me/... or https://youtube.com/..."
                value={drawVideoUrl}
                onChange={(event) => setDrawVideoUrl(event.target.value)}
                className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>

            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              ማስጠንቀቂያ፦ አሸናፊው ከተረጋገጠ በኋላ ሊቀየር አይችልም። Once confirmed, the
              winner is permanently locked and cannot be redrawn.
            </p>

            {drawError && (
              <p
                role="alert"
                className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"
              >
                {drawError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={drawSubmitting}
                onClick={() => setDrawTarget(null)}
                className="min-h-11 rounded-xl border border-gray-200 px-5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  drawSubmitting ||
                  drawTarget.pending_tickets > 0 ||
                  drawTarget.active_tickets === 0
                }
                onClick={() => void submitDraw()}
                className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {drawSubmitting
                  ? "Drawing..."
                  : drawMode === "random"
                    ? "Confirm Random Draw"
                    : "Confirm Manual Winner"}
              </button>
            </div>
          </section>
        </div>
      )}

      {winnerForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget && !savingWinner) {
              setWinnerEditTarget(null);
              setWinnerForm(null);
            }
          }}
        >
          <section
            aria-labelledby="winner-form-heading"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="winner-form-heading"
                  className="text-lg font-semibold text-gray-900"
                >
                  {winnerEditTarget
                    ? "አሸናፊ አርትዕ / Edit Winner"
                    : "አሸናፊ ጨምር / Add Winner"}
                </h2>
                <p className="text-xs text-gray-500">
                  Shown on the homepage የቅርብ ጊዜ አሸናፊዎች strip.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close winner form"
                disabled={savingWinner}
                onClick={() => {
                  setWinnerEditTarget(null);
                  setWinnerForm(null);
                }}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-60"
              >
                ×
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Winner Phone Number / የአሸናፊው ስልክ
                </span>
                <input
                  required
                  type="tel"
                  placeholder="0911XXXXXX (stored masked)"
                  value={winnerForm.phone}
                  onChange={(event) =>
                    updateWinnerForm("phone", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Prize Amount Won / የተሸለመ ሽልማት (ETB)
                </span>
                <input
                  required
                  min="0"
                  step="any"
                  type="number"
                  placeholder="e.g. 5000"
                  value={winnerForm.prizeAmount}
                  onChange={(event) =>
                    updateWinnerForm("prizeAmount", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Lottery Round Name / የዕጣ ስም
                </span>
                <input
                  list="winner-round-names"
                  placeholder="e.g. ቀላል - kelal"
                  value={winnerForm.roundName}
                  onChange={(event) =>
                    updateWinnerForm("roundName", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <datalist id="winner-round-names">
                  {lotteries.map((lottery) => (
                    <option
                      key={String(lottery.id)}
                      value={lottery.title}
                    />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Date / Time / ቀን እና ሰዓት
                </span>
                <input
                  type="datetime-local"
                  value={winnerForm.wonAt}
                  onChange={(event) =>
                    updateWinnerForm("wonAt", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-gray-200 px-3 py-2.5 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={winnerForm.paid}
                  onChange={(event) =>
                    updateWinnerForm("paid", event.target.checked)
                  }
                  className="size-4 accent-emerald-600"
                />
                <span className="text-sm font-semibold text-gray-700">
                  ✓ ተከፍሏል / Prize paid
                </span>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={savingWinner}
                onClick={() => {
                  setWinnerEditTarget(null);
                  setWinnerForm(null);
                }}
                className="min-h-11 rounded-xl border border-gray-200 px-5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingWinner}
                onClick={() => void saveWinner()}
                className="min-h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingWinner ? "Saving..." : "Save winner"}
              </button>
            </div>
          </section>
        </div>
      )}

      {receiptOrder?.receipt_url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setReceiptOrder(null);
          }}
        >
          <section
            aria-labelledby="receipt-preview-heading"
            aria-modal="true"
            className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="receipt-preview-heading"
                  className="font-semibold text-gray-900"
                >
                  Payment Receipt
                </h2>
                <p className="truncate text-xs text-gray-500">
                  {receiptOrder.order_ref}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close receipt preview"
                onClick={() => setReceiptOrder(null)}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
              >
                ×
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receiptOrder.receipt_url}
              alt={`Payment receipt for ${receiptOrder.order_ref}`}
              className="max-h-[70dvh] w-full rounded-xl bg-gray-50 object-contain"
            />
            <a
              href={receiptOrder.receipt_url}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex text-sm font-medium text-emerald-700 hover:underline"
            >
              Open original receipt
            </a>
          </section>
        </div>
      )}

      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`fixed inset-x-4 bottom-5 z-50 mx-auto max-w-lg rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
            toast.tone === "success" ? "bg-emerald-700" : "bg-rose-700"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="shrink-0 rounded px-1 text-white/80 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
