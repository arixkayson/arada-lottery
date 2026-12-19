"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { FormEvent } from "react";
import type {
  LotteryRow,
  OrderRow,
  TicketRow,
} from "../../../lib/database.types";

type AdminTab = "orders" | "lotteries";
type OrderFilter = "pending" | "approved" | "rejected" | "all";
type Toast = { id: number; message: string; tone: "success" | "error" };
type LotteryStatus = "open" | "closed" | "drawn";
type LotteryDraft = { status: LotteryStatus; winningTicket: string };
type NewLotteryForm = {
  title: string;
  prizeTitle: string;
  secondPrize: string;
  ticketPrice: string;
  totalTickets: string;
  drawDate: string;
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
  | "winning_ticket"
  | "is_featured"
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
const INITIAL_LOTTERY_FORM: NewLotteryForm = {
  title: "",
  prizeTitle: "",
  secondPrize: "",
  ticketPrice: "",
  totalTickets: "",
  drawDate: "",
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
    case "closed":
      return "closed";
    case "drawn":
      return "drawn";
    default:
      return "open";
  }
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
    case "closed":
      return "bg-rose-50 text-rose-700";
    case "drawn":
      return "bg-slate-100 text-slate-700";
    default:
      return "bg-amber-50 text-amber-800";
  }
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
  const [lotteryDrafts, setLotteryDrafts] = useState<
    Record<string, LotteryDraft>
  >({});
  const [newLottery, setNewLottery] =
    useState<NewLotteryForm>(INITIAL_LOTTERY_FORM);
  const [creatingLottery, setCreatingLottery] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<AdminOrder | null>(null);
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
      setLotteryDrafts({});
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
  ) {
    const orderId = String(order.id);
    setBusyOrderId(orderId);
    try {
      const response = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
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
      await refreshDashboard(false);
    } catch (error) {
      showToast(getErrorMessage(error), "error");
      await refreshDashboard(false);
    } finally {
      setBusyOrderId(null);
    }
  }

  function draftFor(lottery: AdminLottery): LotteryDraft {
    const id = String(lottery.id);
    return (
      lotteryDrafts[id] ?? {
        status: normalizeLotteryStatus(lottery.status),
        winningTicket: lottery.winning_ticket ?? "",
      }
    );
  }

  function updateLotteryDraft<Field extends keyof LotteryDraft>(
    lottery: AdminLottery,
    field: Field,
    value: LotteryDraft[Field],
  ) {
    const id = String(lottery.id);
    const current = draftFor(lottery);
    setLotteryDrafts((drafts) => ({
      ...drafts,
      [id]: { ...current, [field]: value },
    }));
  }

  async function saveLottery(lottery: AdminLottery) {
    const draft = draftFor(lottery);
    if (draft.status === "drawn" && !draft.winningTicket.trim()) {
      showToast("Enter the winning ticket before marking it drawn.", "error");
      return;
    }

    const id = String(lottery.id);
    setBusyLotteryId(id);
    try {
      const action = draft.status === "drawn" ? "draw" : "update";
      const response = await fetch("/api/admin/lotteries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          lotteryId: lottery.id,
          status: draft.status,
          winningTicket: draft.winningTicket,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? `Could not ${action} lottery.`);
      }

      showToast(
        action === "draw"
          ? `${lottery.title} drawn.`
          : `${lottery.title} updated.`,
        "success",
      );
      setLotteryDrafts((drafts) => {
        const next = { ...drafts };
        delete next[id];
        return next;
      });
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

  async function createLottery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ticketPrice = Number(newLottery.ticketPrice);
    const totalTickets = Number(newLottery.totalTickets);
    const secondPrize = newLottery.secondPrize.trim()
      ? Number(newLottery.secondPrize)
      : null;

    if (
      !Number.isFinite(ticketPrice) ||
      ticketPrice <= 0 ||
      !Number.isInteger(totalTickets) ||
      totalTickets <= 0 ||
      (secondPrize !== null &&
        (!Number.isFinite(secondPrize) || secondPrize < 0))
    ) {
      showToast("Enter valid ticket, total, and second-prize amounts.", "error");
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
          drawDate: newLottery.drawDate,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? "Could not create lottery.");
      }

      setNewLottery({ ...INITIAL_LOTTERY_FORM });
      showToast("Lottery created and opened.", "success");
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
        `Delete "${lottery.title}"? Lotteries with orders or tickets cannot be deleted.`,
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
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gray-900 px-4 py-4 text-white shadow-sm sm:px-5">
          <div>
            <p className="text-xs font-semibold tracking-widest text-emerald-300">
              አራዳ DIGITAL LOTTERY
            </p>
            <h1 className="mt-1 text-xl font-bold">Admin Dashboard</h1>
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
          className="mb-4 flex gap-2"
        >
          {(
            [
              ["orders", "Orders Verification"],
              ["lotteries", "Lotteries"],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`min-h-10 rounded-full px-4 text-sm font-semibold transition ${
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
                        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void updateOrderStatus(order, "reject")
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
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <div role="tabpanel" className="space-y-5">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
              <h2 className="text-lg font-semibold text-gray-900">
                All Lotteries
              </h2>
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
                    const draft = draftFor(lottery);
                    const busy = busyLotteryId === String(lottery.id);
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
                                ? "★ Featured on homepage"
                                : "☆ Feature on homepage"}
                            </button>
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

                        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
                          <label className="block">
                            <span className="mb-1.5 block text-xs font-medium text-gray-600">
                              Status
                            </span>
                            <select
                              value={draft.status}
                              onChange={(event) => {
                                const status = event.target.value;
                                if (
                                  status === "open" ||
                                  status === "closed" ||
                                  status === "drawn"
                                ) {
                                  updateLotteryDraft(
                                    lottery,
                                    "status",
                                    status,
                                  );
                                }
                              }}
                              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                            >
                              <option value="open">Open</option>
                              <option value="closed">Closed</option>
                              <option value="drawn">Drawn</option>
                            </select>
                          </label>
                          <label className="block">
                            <span className="mb-1.5 block text-xs font-medium text-gray-600">
                              Winning ticket
                            </span>
                            <input
                              type="text"
                              value={draft.winningTicket}
                              onChange={(event) =>
                                updateLotteryDraft(
                                  lottery,
                                  "winningTicket",
                                  event.target.value,
                                )
                              }
                              placeholder="e.g. 34"
                              className="h-10 w-full rounded-lg border border-gray-200 px-3 font-mono text-sm text-gray-800 outline-none placeholder:font-sans placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveLottery(lottery)}
                            className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {busy
                              ? "Saving..."
                              : draft.status === "drawn"
                                ? "Draw Lottery"
                                : "Save"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteLottery(lottery)}
                            className="min-h-10 rounded-lg border border-rose-200 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-5">
              <h2 className="text-lg font-semibold text-gray-900">
                Create New Lottery
              </h2>
              <form
                onSubmit={createLottery}
                className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-gray-600">
                    Title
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
                    Prize title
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
                    Second prize (ETB)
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
                    Ticket price (ETB)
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
                    Total tickets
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
                    Draw date
                  </span>
                  <input
                    required
                    type="date"
                    value={newLottery.drawDate}
                    onChange={(event) =>
                      setNewLottery((form) => ({
                        ...form,
                        drawDate: event.target.value,
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </label>
                <div className="flex items-end sm:col-span-2 lg:col-span-3">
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
        )}
      </main>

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
