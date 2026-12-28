"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import {
  isValidEmail,
  isValidName,
  isValidPhone,
  sanitizePhoneInput,
} from "../lib/validation";
import OrganiserSelect2, {
  type OrganiserOption,
} from "../components/organiser-select2";

type FilterKind = "All" | "Organisers" | "Solo" | "Free only";
type RecipientKind = "Organiser" | "Solo player";
type PaymentKind = "Paid to me" | "Pending (invoiced)" | "Free";
type FreeOption = "Partner" | "Reviewer" | "Other";

interface GameEntry {
  id: string;
  userId: string;
  allocationId: string | null;
  name: string;
  type: "Organiser" | "Organiser (you)" | "Solo";
  phone: string;
  room: string;
  games: number;
  played: number;
  paidVia: "Paid to me" | "Free" | "Razorpay" | "Pending";
  amount?: number | null;
  refNote?: string | null;
  actionLabel: "Teams →" | "Result →" | "Remove";
}

interface SummaryMetrics {
  organisers: number;
  soloPlayers: number;
  gamesOut: number;
  gamesPlayed: number;
}

const PAYMENT_BADGE_STYLES: Record<GameEntry["paidVia"], string> = {
  "Paid to me": "bg-amber-50 text-amber-700 border-amber-200/80",
  Free: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  Razorpay: "bg-purple-50 text-purple-700 border-purple-200/80",
  Pending: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function AdminSummaryPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<GameEntry[]>([]);
  const [summaryMetrics, setSummaryMetrics] = useState<SummaryMetrics>({
    organisers: 0,
    soloPlayers: 0,
    gamesOut: 0,
    gamesPlayed: 0,
  });
  const [filter, setFilter] = useState<FilterKind>("All");
  const [search, setSearch] = useState("");

  // Give games form state
  const [kind, setKind] = useState<RecipientKind>("Organiser");
  const [organisers, setOrganisers] = useState<OrganiserOption[]>([]);
  const [selectedOrganiser, setSelectedOrganiser] =
    useState<OrganiserOption | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [room, setRoom] = useState("Room 1");
  const [gameCount, setGameCount] = useState("10");
  const [payment, setPayment] = useState<PaymentKind>("Free");
  const [freeOption, setFreeOption] = useState<FreeOption>("Partner");
  const [customFreeReason, setCustomFreeReason] = useState("");
  const [freeMenuOpen, setFreeMenuOpen] = useState(false);
  const freeMenuRef = useRef<HTMLDivElement>(null);
  const [amount, setAmount] = useState("");
  const [refNote, setRefNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [givenToast, setGivenToast] = useState(false);

  const loadSummary = useCallback(async () => {
    const [summaryData, organisersData] = await Promise.all([
      apiFetch<{
        success: boolean;
        metrics: SummaryMetrics;
        entries: GameEntry[];
      }>("/admin/summary"),
      apiFetch<{
        success: boolean;
        organisers: OrganiserOption[];
      }>("/admin/organisers"),
    ]);
    setSummaryMetrics(summaryData.metrics);
    setEntries(summaryData.entries);
    setOrganisers(organisersData.organisers);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiFetch<{
        success: boolean;
        metrics: SummaryMetrics;
        entries: GameEntry[];
      }>("/admin/summary"),
      apiFetch<{
        success: boolean;
        organisers: OrganiserOption[];
      }>("/admin/organisers"),
    ]).then(([summaryData, organisersData]) => {
      if (!active) return;
      setSummaryMetrics(summaryData.metrics);
      setEntries(summaryData.entries);
      setOrganisers(organisersData.organisers);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        freeMenuRef.current &&
        !freeMenuRef.current.contains(e.target as Node)
      ) {
        setFreeMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter === "Organisers" && !entry.type.startsWith("Organiser")) {
        return false;
      }
      if (filter === "Solo" && entry.type !== "Solo") {
        return false;
      }
      if (filter === "Free only" && entry.paidVia !== "Free") {
        return false;
      }
      if (query) {
        const matchesName = entry.name.toLowerCase().includes(query);
        const matchesPhone = entry.phone.toLowerCase().includes(query);
        return matchesName || matchesPhone;
      }
      return true;
    });
  }, [entries, filter, search]);

  const metrics = [
    { label: "Organisers", value: summaryMetrics.organisers },
    { label: "Solo players", value: summaryMetrics.soloPlayers },
    { label: "Games out", value: summaryMetrics.gamesOut },
    { label: "Games played", value: summaryMetrics.gamesPlayed },
  ];

  async function handleGiveGames(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    if (kind === "Organiser" && !selectedOrganiser) {
      setFormError("Please select an organiser");
      return;
    }
    if (kind === "Solo player") {
      if (!isValidName(name)) {
        setFormError("Name must be at least 2 characters");
        return;
      }
      if (!isValidPhone(phone)) {
        setFormError("Phone number must be 10 digits");
        return;
      }
    }
    const resolvedFreeReason =
      freeOption === "Other" ? customFreeReason.trim() : freeOption;
    if (
      payment === "Free" &&
      freeOption === "Other" &&
      resolvedFreeReason.length < 3
    ) {
      setFormError("Please enter a reason (at least 3 characters)");
      return;
    }
    setSubmitting(true);
    try {
      const parsedGames = Math.max(1, Number.parseInt(gameCount, 10) || 1);
      const paidVia = payment === "Pending (invoiced)" ? "Pending" : payment;
      await apiFetch("/admin/give-games", {
        method: "POST",
        body: JSON.stringify({
          kind,
          organiserId:
            kind === "Organiser" ? selectedOrganiser?.id : undefined,
          name:
            kind === "Organiser"
              ? selectedOrganiser?.name
              : name.trim() || "New Player",
          phone:
            kind === "Organiser" ? selectedOrganiser?.phone : phone.trim(),
          email:
            kind === "Organiser"
              ? (selectedOrganiser?.email ?? "")
              : email.trim(),
          room,
          games: parsedGames,
          paidVia,
          freeReason: payment === "Free" ? resolvedFreeReason : undefined,
          amount: payment === "Free" ? null : Number(amount) || null,
          refNote: refNote.trim() || undefined,
        }),
      });
      await loadSummary();
      setSelectedOrganiser(null);
      setName("");
      setPhone("");
      setEmail("");
      setFreeOption("Partner");
      setCustomFreeReason("");
      setAmount("");
      setRefNote("");
      setGivenToast(true);
      setTimeout(() => setGivenToast(false), 2500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to give games");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRowAction(entry: GameEntry) {
    if (entry.actionLabel === "Remove" && entry.allocationId) {
      await apiFetch(`/admin/allocations/${entry.allocationId}`, {
        method: "DELETE",
      });
      await loadSummary();
    } else if (entry.actionLabel === "Teams →") {
      router.push(`/admin/organisers/${entry.userId}`);
    } else if (entry.actionLabel === "Result →") {
      router.push(
        `/admin/results?userId=${encodeURIComponent(entry.userId)}&room=${encodeURIComponent(entry.room)}`,
      );
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      {/* Left Column: Metrics + Filters + Table */}
      <section className="min-w-0">
        <h1 className="mb-5 text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
          Summary
        </h1>

        <div className="mb-5 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]"
            >
              <p className="mb-1 text-xs font-medium text-[#726b80]">
                {metric.label}
              </p>
              <p className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
                {metric.value}
              </p>
            </div>
          ))}
        </div>

        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            {(["All", "Organisers", "Solo", "Free only"] as FilterKind[]).map(
              (item) => {
                const chosen = filter === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setFilter(item)}
                    className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                      chosen
                        ? "border-[#1f162b] bg-[#1f162b] text-white"
                        : "border-[#ded9e7] bg-white text-[#5d556b] hover:border-[#b9aecb] hover:text-[#1f1930]"
                    }`}
                  >
                    {item}
                  </button>
                );
              },
            )}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone"
            className="w-full rounded-lg border border-[#ded9e7] bg-white px-3.5 py-2 text-xs text-[#1f1930] placeholder:text-[#968fa3] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none sm:w-64"
          />
        </div>

        <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Phone</th>
                  <th className="px-3 py-3">Room</th>
                  <th className="px-3 py-3 text-right">Games</th>
                  <th className="px-3 py-3 text-right">Played</th>
                  <th className="px-3 py-3 text-right">Left</th>
                  <th className="px-3 py-3">Paid via</th>
                  <th className="px-4 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-8 text-center text-sm text-[#726b80]"
                    >
                      No matching organisers or players found.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((row) => {
                    const left = Math.max(0, row.games - row.played);
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-[#faf8ff]"
                      >
                        <td className="px-4 py-3.5 font-semibold text-[#1f1930] whitespace-nowrap">
                          {row.name}
                        </td>
                        <td className="px-3 py-3.5 text-[#5d556b] whitespace-nowrap">
                          {row.type}
                        </td>
                        <td className="px-3 py-3.5 font-mono text-xs text-[#5d556b] whitespace-nowrap">
                          {row.phone}
                        </td>
                        <td className="px-3 py-3.5 text-[#5d556b] whitespace-nowrap">
                          {row.room}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {row.games}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums">
                          {row.played}
                        </td>
                        <td className="px-3 py-3.5 text-right font-bold text-[#1f1930] tabular-nums">
                          {left}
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
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleRowAction(row)}
                            className={`text-xs font-semibold underline-offset-2 hover:underline ${
                              row.actionLabel === "Remove"
                                ? "text-rose-600 hover:text-rose-700"
                                : "text-[#6330c7] hover:text-[#4b1fa3]"
                            }`}
                          >
                            {row.actionLabel}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Right Column: Give games card */}
      <aside className="rounded-xl border border-[#e6e1ed] bg-white p-5 shadow-[0_2px_8px_rgba(50,16,102,0.05)] sm:p-6">
        <h2 className="mb-4 text-xl font-bold tracking-tight text-[#1f1930]">
          Give games
        </h2>

        {formError && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {formError}
          </div>
        )}

        <form onSubmit={handleGiveGames} className="space-y-3.5">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
              To
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["Organiser", "Solo player"] as RecipientKind[]).map(
                (option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setKind(option)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      kind === option
                        ? "border-[#6330c7] bg-[#6330c7] text-white shadow-xs"
                        : "border-[#ded9e7] bg-white text-[#5d556b] hover:border-[#b9aecb]"
                    }`}
                  >
                    {option}
                  </button>
                ),
              )}
            </div>
          </div>

          {kind === "Organiser" ? (
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Organiser <span className="text-rose-500">*</span>
              </span>
              <OrganiserSelect2
                organisers={organisers}
                value={selectedOrganiser}
                onChange={setSelectedOrganiser}
              />
            </div>
          ) : (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                  Name <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="School / company / person"
                  className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                  Phone (login) <span className="text-rose-500">*</span>
                </span>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) =>
                    setPhone(sanitizePhoneInput(e.target.value))
                  }
                  placeholder="98xxx xxxxx"
                  className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                />
              </label>
            </>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Room
              </span>
              <select
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
              >
                <option value="Room 1">Room 1</option>
                <option value="Room 2" disabled>
                  Room 2
                </option>
                <option value="Room 3" disabled>
                  Room 3
                </option>
                <option value="Room 4" disabled>
                  Room 4
                </option>
                <option value="Room 5" disabled>
                  Room 5
                </option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                No. of games <span className="text-rose-500">*</span>
              </span>
              <input
                type="number"
                min={1}
                value={gameCount}
                onChange={(e) => setGameCount(e.target.value)}
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
              />
            </label>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
              Payment
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                ["Paid to me", "Pending (invoiced)", "Free"] as PaymentKind[]
              ).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setPayment(option)}
                  className={`rounded-lg border px-2 py-2 text-[11px] leading-tight font-semibold transition ${
                    payment === option
                      ? "border-[#6330c7] bg-[#6330c7] text-white shadow-xs"
                      : "border-[#ded9e7] bg-white text-[#5d556b] hover:border-[#b9aecb]"
                  }`}
                >
                  {option === "Pending (invoiced)" ? (
                    <>
                      Pending
                      <br />
                      (invoiced)
                    </>
                  ) : (
                    option
                  )}
                </button>
              ))}
            </div>
          </div>

          {payment === "Free" && (
            <div ref={freeMenuRef} className="relative">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Why free?
              </span>
              <button
                type="button"
                onClick={() => setFreeMenuOpen((prev) => !prev)}
                className={`flex w-full items-center justify-between rounded-lg border bg-white px-3 py-2 text-left text-[13px] transition ${
                  freeMenuOpen
                    ? "border-[#6330c7] ring-2 ring-[#6330c7]/20"
                    : "border-[#dcd6e6] hover:border-[#b9aecb]"
                }`}
              >
                <span
                  className={
                    freeOption === "Other" && !customFreeReason.trim()
                      ? "text-[#9c95a8]"
                      : "text-[#1f1930]"
                  }
                >
                  {freeOption === "Other"
                    ? customFreeReason.trim() || "other"
                    : freeOption}
                </span>
                <span className="text-[10px] text-[#726b80]">
                  {freeMenuOpen ? "▲" : "▼"}
                </span>
              </button>

              {freeMenuOpen && (
                <div className="absolute right-0 left-0 z-20 mt-1.5 space-y-1 rounded-lg border border-[#dcd6e6] bg-white p-1.5 shadow-lg">
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-[#1f1930] hover:bg-[#faf8ff]">
                    <input
                      type="radio"
                      name="freeOption"
                      checked={freeOption === "Partner"}
                      onChange={() => {
                        setFreeOption("Partner");
                        setFreeMenuOpen(false);
                      }}
                      className="accent-[#6330c7]"
                    />
                    <span>Partner</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-[#1f1930] hover:bg-[#faf8ff]">
                    <input
                      type="radio"
                      name="freeOption"
                      checked={freeOption === "Reviewer"}
                      onChange={() => {
                        setFreeOption("Reviewer");
                        setFreeMenuOpen(false);
                      }}
                      className="accent-[#6330c7]"
                    />
                    <span>Reviewer</span>
                  </label>

                  <div
                    onClick={() => setFreeOption("Other")}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 hover:bg-[#faf8ff]"
                  >
                    <input
                      type="radio"
                      name="freeOption"
                      checked={freeOption === "Other"}
                      onChange={() => setFreeOption("Other")}
                      className="accent-[#6330c7]"
                    />
                    <input
                      type="text"
                      value={customFreeReason}
                      onFocus={() => setFreeOption("Other")}
                      onChange={(e) => {
                        setFreeOption("Other");
                        setCustomFreeReason(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          setFreeMenuOpen(false);
                        }
                      }}
                      placeholder="other"
                      className="w-full rounded border border-[#dcd6e6] bg-white px-2.5 py-1 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Amount (₹)
              </span>
              <input
                type="number"
                min={0}
                disabled={payment === "Free"}
                value={payment === "Free" ? "" : amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={
                  payment === "Free" ? "Free (₹0)" : "Paid or invoiced"
                }
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Ref / note
              </span>
              <input
                type="text"
                value={refNote}
                onChange={(e) => setRefNote(e.target.value)}
                placeholder="Invoice, UPI ref"
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full rounded-lg bg-[#ff8238] py-2.5 text-sm font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324] active:scale-[0.99] disabled:opacity-60"
          >
            {submitting
              ? "Saving..."
              : givenToast
                ? "Games added ✓"
                : "Give games"}
          </button>
        </form>
      </aside>
    </div>
  );
}
