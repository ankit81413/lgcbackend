"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../lib/api";

type PaymentFilter = "All" | "Razorpay" | "Paid to me" | "Pending" | "Free";

interface PaymentTotals {
  razorpayAmount: number;
  razorpayGames: number;
  paidToMeAmount: number;
  paidToMeGames: number;
  pendingAmount: number;
  pendingGames: number;
  freeGames: number;
}

interface PaymentRow {
  id: string;
  date: string;
  who: string;
  type: "Organiser" | "Solo";
  room: string;
  games: number;
  paidVia: "Paid to me" | "Free" | "Razorpay" | "Pending";
  amount: number | null;
  reference: string;
}

interface RoomPriceItem {
  room: string;
  price: number;
}

const PAYMENT_BADGE_STYLES: Record<PaymentRow["paidVia"], string> = {
  "Paid to me": "bg-amber-50 text-amber-700 border-amber-200/80",
  Free: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  Razorpay: "bg-purple-50 text-purple-700 border-purple-200/80",
  Pending: "bg-rose-50 text-rose-700 border-rose-200/80",
};

const DEFAULT_PRICES: RoomPriceItem[] = [
  { room: "Room 1", price: 299 },
  { room: "Room 2", price: 299 },
  { room: "Room 3", price: 299 },
  { room: "Room 4", price: 299 },
];

export default function AdminPaymentsPage() {
  const [totals, setTotals] = useState<PaymentTotals>({
    razorpayAmount: 0,
    razorpayGames: 0,
    paidToMeAmount: 0,
    paidToMeGames: 0,
    pendingAmount: 0,
    pendingGames: 0,
    freeGames: 0,
  });
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [filter, setFilter] = useState<PaymentFilter>("All");
  const [markingId, setMarkingId] = useState<string | null>(null);

  const [roomPrices, setRoomPrices] = useState<RoomPriceItem[]>(DEFAULT_PRICES);
  const [savingPrices, setSavingPrices] = useState(false);
  const [pricesSavedToast, setPricesSavedToast] = useState(false);

  const loadPayments = useCallback(async () => {
    const data = await apiFetch<{
      success: boolean;
      totals: PaymentTotals;
      rows: PaymentRow[];
    }>("/admin/payments");
    setTotals(data.totals);
    setRows(data.rows);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiFetch<{
        success: boolean;
        totals: PaymentTotals;
        rows: PaymentRow[];
      }>("/admin/payments"),
      apiFetch<{
        success: boolean;
        prices: RoomPriceItem[];
      }>("/admin/room-prices").catch(() => null),
    ]).then(([paymentsData, pricesData]) => {
      if (!active) return;
      setTotals(paymentsData.totals);
      setRows(paymentsData.rows);
      if (pricesData?.prices?.length) {
        setRoomPrices(pricesData.prices);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const filteredRows = useMemo(() => {
    if (filter === "All") return rows;
    return rows.filter((row) => row.paidVia === filter);
  }, [filter, rows]);

  async function handleMarkPaid(id: string) {
    setMarkingId(id);
    try {
      await apiFetch(`/admin/payments/${id}/mark-paid`, { method: "PATCH" });
      await loadPayments();
    } finally {
      setMarkingId(null);
    }
  }

  async function handleSavePrices(e: FormEvent) {
    e.preventDefault();
    setSavingPrices(true);
    try {
      await apiFetch("/admin/room-prices", {
        method: "PUT",
        body: JSON.stringify({ prices: roomPrices }),
      });
      setPricesSavedToast(true);
      setTimeout(() => setPricesSavedToast(false), 2500);
    } finally {
      setSavingPrices(false);
    }
  }

  function handleDownloadExcel() {
    const headers = [
      "Date",
      "Who",
      "Type",
      "Room",
      "Games",
      "Via",
      "Amount",
      "Reference",
    ];
    const csvRows = [
      headers.join(","),
      ...filteredRows.map((r) =>
        [
          new Date(r.date).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Asia/Kolkata" }),
          r.who,
          r.type,
          r.room,
          r.games,
          r.paidVia,
          r.paidVia === "Free" || !r.amount ? 0 : r.amount,
          r.reference,
        ]
          .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
          .join(","),
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lgc-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-5">
      {/* Header row with Download (Excel) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
          Payments
        </h1>
        <button
          type="button"
          onClick={handleDownloadExcel}
          className="rounded-lg border border-[#6330c7]/40 bg-white px-4 py-2 text-xs font-semibold text-[#3a1170] shadow-xs transition hover:bg-[#faf8ff]"
        >
          Download (Excel)
        </button>
      </div>

      {/* 2-Column Layout: Left Totals + Ledger, Right Razorpay price per Room */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {/* Totals */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#e6e1ed] bg-white px-4 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
              <p className="mb-1 text-[11px] font-semibold tracking-wider text-[#6330c7] uppercase">
                Razorpay
              </p>
              <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
                ₹{totals.razorpayAmount.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-[#726b80]">
                {totals.razorpayGames} games · solo buyers
              </p>
            </div>

            <div className="rounded-xl border border-[#e6e1ed] bg-white px-4 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
              <p className="mb-1 text-[11px] font-semibold tracking-wider text-amber-700 uppercase">
                Paid to you directly
              </p>
              <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
                ₹{totals.paidToMeAmount.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-[#726b80]">
                {totals.paidToMeGames} games · entered by you
              </p>
            </div>

            <div className="rounded-xl border border-[#e6e1ed] bg-white px-4 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
              <p className="mb-1 text-[11px] font-semibold tracking-wider text-rose-600 uppercase">
                Pending (invoiced)
              </p>
              <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
                ₹{totals.pendingAmount.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-[#726b80]">
                {totals.pendingGames} games · not yet paid
              </p>
            </div>

            <div className="rounded-xl border border-[#e6e1ed] bg-white px-4 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
              <p className="mb-1 text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">
                Free
              </p>
              <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
                {totals.freeGames} games
              </p>
              <p className="mt-1 text-xs text-[#726b80]">
                partners, demos, replacements
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                "All",
                "Razorpay",
                "Paid to me",
                "Pending",
                "Free",
              ] as PaymentFilter[]
            ).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                  filter === item
                    ? "border-[#1f162b] bg-[#1f162b] text-white"
                    : "border-[#ded9e7] bg-white text-[#5d556b] hover:border-[#b9aecb] hover:text-[#1f1930]"
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          {/* Ledger Table */}
          <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-3 py-3">Who</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Room</th>
                    <th className="px-3 py-3 text-right">Games</th>
                    <th className="px-3 py-3">Via</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-8 text-center text-sm text-[#726b80]"
                      >
                        No payment records yet.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr key={row.id} className="hover:bg-[#faf8ff]">
                        <td className="px-4 py-3.5 text-[#5d556b] whitespace-nowrap">
                          {new Date(row.date).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Asia/Kolkata" })}
                        </td>
                        <td className="px-3 py-3.5 font-semibold text-[#1f1930] whitespace-nowrap">
                          {row.who}
                        </td>
                        <td className="px-3 py-3.5 text-[#5d556b] whitespace-nowrap">
                          {row.type}
                        </td>
                        <td className="px-3 py-3.5 text-[#5d556b] whitespace-nowrap">
                          {row.room}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {row.games}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              PAYMENT_BADGE_STYLES[row.paidVia]
                            }`}
                          >
                            {row.paidVia}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-right font-semibold tabular-nums whitespace-nowrap">
                          {row.paidVia === "Free" || !rAmountOrNull(row.amount)
                            ? "—"
                            : `₹${row.amount!.toLocaleString("en-IN")}`}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          <span>{row.reference}</span>
                          {row.paidVia === "Pending" && (
                            <>
                              <span className="mx-1.5 text-[#b9aecb]">·</span>
                              <button
                                type="button"
                                disabled={markingId === row.id}
                                onClick={() => void handleMarkPaid(row.id)}
                                className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3] disabled:opacity-50"
                              >
                                {markingId === row.id
                                  ? "Saving..."
                                  : "Mark paid"}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Razorpay price per Room */}
        <aside className="rounded-xl border border-[#e6e1ed] bg-white p-5 shadow-[0_2px_8px_rgba(50,16,102,0.05)]">
          <h2 className="mb-4 text-base font-bold text-[#1f1930]">
            Razorpay price per Room
          </h2>
          <form onSubmit={handleSavePrices} className="space-y-3">
            {roomPrices.map((item, idx) => (
              <div
                key={item.room}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-xs font-medium text-[#585263]">
                  {item.room}
                </span>
                <div className="flex w-32 items-center rounded-lg border border-[#dcd6e6] bg-white px-2.5 py-1.5 focus-within:border-[#6330c7] focus-within:ring-2 focus-within:ring-[#6330c7]/20">
                  <span className="mr-1 text-xs text-[#726b80]">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={item.price}
                    onChange={(e) => {
                      const nextVal = Math.max(
                        0,
                        Number.parseInt(e.target.value, 10) || 0,
                      );
                      setRoomPrices((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, price: nextVal } : p,
                        ),
                      );
                    }}
                    className="w-full bg-transparent text-xs font-medium text-[#1f1930] focus:outline-none"
                  />
                </div>
              </div>
            ))}

            <button
              type="submit"
              disabled={savingPrices}
              className="mt-2 w-full rounded-lg bg-[#6330c7] py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#5224ad] disabled:opacity-60"
            >
              {savingPrices
                ? "Saving..."
                : pricesSavedToast
                  ? "Prices saved ✓"
                  : "Save prices"}
            </button>
          </form>
        </aside>
      </div>
    </section>
  );
}

function rAmountOrNull(amount: number | null): boolean {
  return typeof amount === "number" && amount > 0;
}
