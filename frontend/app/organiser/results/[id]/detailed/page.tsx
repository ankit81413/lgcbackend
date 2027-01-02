"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../../../../lib/api";
import {
  exportAllTeamsExcel,
  exportSingleTeamExcel,
} from "../../../../lib/exportDetailedReportExcel";

interface LogCallEntry {
  sectorId: string;
  direction: "up" | "down";
  effect: string;
  readingDelta: number;
  reasoningDelta: number;
}

interface LogNewsEntry {
  newsId: string;
  headline: string;
  sittingOutReason: string | null;
  readingDelta: number;
  reasoningDelta: number;
  calls: LogCallEntry[];
}

interface RoundTradeEntry {
  sectorId: string;
  action: "buy" | "sell";
  deltaUnits: number;
  unitsAfter: number;
  unitPrice: number;
  totalInvested: number;
  movePct: number;
  profit: number;
}

interface HoldingEntry {
  units: number;
  priceAfter: number;
  value: number;
}

interface RoundHistoryEntry {
  round: number | "wildcard";
  newsIds: string[];
  readingScore: number;
  reasoningScore: number;
  maxReadingScore: number;
  maxReasoningScore: number;
  logEntries: LogNewsEntry[];
  trades: RoundTradeEntry[];
  totalInvested: number;
  roundProfit: number;
  cashAfter: number | null;
  portfolioValueAfter: number | null;
  holdingsAfter: Record<string, HoldingEntry>;
  legacyFallback?: boolean;
}

interface DetailedTeam {
  teamId: string;
  teamName: string;
  captainName: string;
  captainPhone: string;
  joined: boolean;
  completed: boolean;
  status: string;
  archetype?: string | null;
  finishedAt: string | null;
  totalReading: number;
  maxReading: number;
  readingPercentage: number;
  totalReasoning: number;
  maxReasoning: number;
  reasoningPercentage: number;
  cash: number;
  holdingsValue: number;
  portfolioValue: number;
  totalProfit: number;
  returnPercentage: number;
  currentHoldings: Record<string, { units: number; price: number; value: number }>;
  rounds: RoundHistoryEntry[];
}

interface DetailedReportResponse {
  success: boolean;
  report: {
    id: string;
    gameName: string;
    organiserName: string;
    room: string;
    date: string;
    teamsCount: number;
    status: string;
    teams: DetailedTeam[];
  };
}

function formatInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const sign = val < 0 ? "-" : "";
  return `${sign}₹${Math.abs(val).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSignedInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const sign = val > 0 ? "+" : val < 0 ? "-" : "";
  return `${sign}₹${Math.abs(val).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function DetailedTeamReportPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? decodeURIComponent(params.id) : "";

  const [data, setData] = useState<DetailedReportResponse["report"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [openHoldingsByRound, setOpenHoldingsByRound] = useState<Record<string, boolean>>({});
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!id) return
    let cancelled = false;

    const loadReport = () => {
      void apiFetch<DetailedReportResponse>(
        `/organiser/results/${encodeURIComponent(id)}/detailed`,
      )
        .then((res) => {
          if (cancelled) return;
          setData(res.report);
          setSelectedTeamId((prev) => {
            if (prev && res.report.teams.some((t) => t.teamId === prev)) return prev;
            if (res.report.teams.length > 0) {
              const firstJoined =
                res.report.teams.find((t) => t.joined) ?? res.report.teams[0];
              return firstJoined.teamId;
            }
            return prev;
          });
        })
        .catch((err) => {
          if (cancelled) return;
          setError((prev) => prev ?? (err instanceof Error ? err.message : "Failed to load detailed report"));
        });
    };

    loadReport();
    const interval = window.setInterval(loadReport, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [id]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const filteredTeams = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.teams;
    return data.teams.filter(
      (t) =>
        t.teamName.toLowerCase().includes(q) ||
        t.captainName.toLowerCase().includes(q) ||
        t.captainPhone.includes(q),
    );
  }, [data, searchQuery]);

  const selectedTeam = useMemo(() => {
    if (!data) return null;
    return data.teams.find((t) => t.teamId === selectedTeamId) ?? data.teams[0] ?? null;
  }, [data, selectedTeamId]);

  const toggleHoldings = (roundKey: string) => {
    setOpenHoldingsByRound((prev) => ({
      ...prev,
      [roundKey]: !prev[roundKey],
    }));
  };

  const handleExportTeamExcel = async () => {
    if (!data || !selectedTeam) return;
    await exportSingleTeamExcel(
      {
        gameName: data.gameName,
        room: data.room,
        date: data.date,
        status: data.status,
      },
      selectedTeam,
    );
  };

  const handleExportAllTeamsExcel = async () => {
    if (!data) return;
    await exportAllTeamsExcel(
      {
        gameName: data.gameName,
        room: data.room,
        date: data.date,
        status: data.status,
      },
      data.teams,
    );
  };

  if (error) {
    return (
      <div className="relative left-1/2 w-screen -translate-x-1/2 px-6 py-6">
        <Link
          href={`/organiser/results/${encodeURIComponent(id)}`}
          className="inline-block text-xs font-semibold text-[#5b21b6] hover:underline"
        >
          ← Back to Results
        </Link>
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      </div>
    );
  }

  if (!data || !selectedTeam) {
    return (
      <div className="relative left-1/2 w-screen -translate-x-1/2 px-6 py-10 text-sm text-[#726b80]">
        Loading detailed report...
      </div>
    );
  }

  return (
    <div className="relative left-1/2 w-screen -translate-x-1/2 space-y-4 px-4 pb-10 sm:px-6">
      {/* Top 100vw Bar: Tournament Details + Select2 Searchable Team Dropdown */}
      <div className="rounded-xl border border-[#e5e1f0] bg-white px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href={`/organiser/results/${encodeURIComponent(id)}`}
              className="inline-block text-xs font-semibold text-[#5b21b6] hover:underline"
            >
              ← Back to Results
            </Link>
            <h1 className="mt-0.5 flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#1f1930] sm:text-2xl">
              <span>{data.gameName} — Detailed Team Report</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            </h1>
            <p className="text-xs font-medium text-[#6b7280]">
              {data.room} · {formatDate(data.date)} · {data.teamsCount} Teams · Status:{" "}
              <span className="font-semibold text-[#1f1930]">{data.status}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Searchable Select2-style Dropdown */}
            <div ref={dropdownRef} className="relative min-w-[290px] sm:min-w-[340px]">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
                Select Team (Select2 Search)
              </label>
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2 text-left text-xs font-semibold text-[#1f1930] shadow-xs transition hover:border-[#7c3aed]"
              >
                <span className="truncate">
                  {selectedTeam.teamName} (Capt: {selectedTeam.captainName}) — {selectedTeam.status}
                </span>
                <span className="ml-2 text-[#6b7280]">▼</span>
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 z-50 mt-1.5 w-full rounded-xl border border-[#e2e8f0] bg-white p-2 shadow-xl">
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search team, captain, or phone..."
                    className="mb-2 w-full rounded-lg border border-[#cbd5e1] px-3 py-1.5 text-xs text-[#1f1930] outline-none focus:border-[#7c3aed]"
                  />
                  <div className="max-h-64 overflow-y-auto">
                    {filteredTeams.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-[#6b7280]">No matching teams</p>
                    ) : (
                      filteredTeams.map((team) => {
                        const active = team.teamId === selectedTeam.teamId;
                        return (
                          <button
                            key={team.teamId}
                            type="button"
                            onClick={() => {
                              setSelectedTeamId(team.teamId);
                              setDropdownOpen(false);
                              setSearchQuery("");
                              setOpenHoldingsByRound({});
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                              active
                                ? "bg-[#f3e8ff] font-bold text-[#5b21b6]"
                                : "text-[#1f1930] hover:bg-[#f8fafc]"
                            }`}
                          >
                            <div>
                              <p className="font-semibold">{team.teamName}</p>
                              <p className="text-[11px] text-[#64748b]">
                                Capt: {team.captainName} · {team.captainPhone}
                              </p>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                team.completed
                                  ? "bg-emerald-100 text-emerald-700"
                                  : team.joined
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {team.status}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleExportTeamExcel()}
              className="mt-4 cursor-pointer rounded-lg bg-[#5b21b6] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#4c1d95]"
            >
              ⬇ Export Team Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => void handleExportAllTeamsExcel()}
              className="mt-4 cursor-pointer rounded-lg bg-[#0d9488] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#0f766e]"
            >
              ⬇ Export All Teams (.xlsx)
            </button>
          </div>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#e5e1f0] bg-white px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
            Reading Score / Max
          </p>
          <p className="mt-1 text-xl font-bold text-[#1f1930]">
            {selectedTeam.totalReading} <span className="text-sm font-medium text-[#64748b]">/ {selectedTeam.maxReading}</span>
          </p>
          <p className="text-xs font-semibold text-[#5b21b6]">{selectedTeam.readingPercentage}%</p>
        </div>

        <div className="rounded-xl border border-[#e5e1f0] bg-white px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
            Reasoning Score / Max
          </p>
          <p className="mt-1 text-xl font-bold text-[#1f1930]">
            {selectedTeam.totalReasoning} <span className="text-sm font-medium text-[#64748b]">/ {selectedTeam.maxReasoning}</span>
          </p>
          <p className="text-xs font-semibold text-[#0d9488]">{selectedTeam.reasoningPercentage}%</p>
        </div>

        <div className="rounded-xl border border-[#e5e1f0] bg-white px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
            Ending Portfolio Value
          </p>
          <p className="mt-1 text-xl font-bold text-[#1f1930]">
            {formatInr(selectedTeam.portfolioValue)}
          </p>
          <p className="text-xs text-[#64748b]">
            Holdings: {formatInr(selectedTeam.holdingsValue)}
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e1f0] bg-white px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
            Cash in Hand
          </p>
          <p className="mt-1 text-xl font-bold text-[#1f1930]">
            {formatInr(selectedTeam.cash)}
          </p>
          <p className="text-xs text-[#64748b]">Starting: ₹1,00,00,000.00</p>
        </div>

        <div className="rounded-xl border border-[#e5e1f0] bg-white px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7280]">
            Total Profit / Return
          </p>
          <p
            className={`mt-1 text-xl font-bold ${
              selectedTeam.totalProfit > 0
                ? "text-emerald-600"
                : selectedTeam.totalProfit < 0
                  ? "text-rose-600"
                  : "text-[#1f1930]"
            }`}
          >
            {formatSignedInr(selectedTeam.totalProfit)}
          </p>
          <p
            className={`text-xs font-bold ${
              selectedTeam.returnPercentage > 0
                ? "text-emerald-600"
                : selectedTeam.returnPercentage < 0
                  ? "text-rose-600"
                  : "text-[#64748b]"
            }`}
          >
            {selectedTeam.returnPercentage > 0 ? "+" : ""}
            {selectedTeam.returnPercentage.toFixed(2)}%
          </p>
        </div>
      </div>

      {/* Round-by-Round Section */}
      {!selectedTeam.joined ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm font-medium text-amber-800">
          This team did not join the match yet.
        </div>
      ) : selectedTeam.rounds.length === 0 ? (
        <div className="rounded-xl border border-[#e5e1f0] bg-white p-6 text-sm text-[#64748b]">
          No round activity recorded yet for this team.
        </div>
      ) : (
        <div className="space-y-4">
          {selectedTeam.rounds.map((r) => {
            const roundKey = String(r.round);
            const roundTitle = r.round === "wildcard" ? "Wildcard" : `Round ${r.round}`;
            const isHoldingsOpen = Boolean(openHoldingsByRound[roundKey]);
            const holdingEntries = Object.entries(r.holdingsAfter || {});
            const totalRoundHoldingsValue = holdingEntries.reduce(
              (sum, [, h]) => sum + (h.value || 0),
              0,
            );
            const roundFundTotal = (r.cashAfter ?? 0) + totalRoundHoldingsValue;

            return (
              <div
                key={roundKey}
                className="overflow-hidden rounded-xl border border-[#dcd6eb] bg-white shadow-xs"
              >
                {/* Round Header + Your Holdings Dropdown on the Right */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e1f0] bg-[#f8f6ff] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-lg bg-[#5b21b6] px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-white">
                      {roundTitle}
                    </span>
                    <span className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-[#1f1930] ring-1 ring-[#e2e8f0]">
                      Reading:{" "}
                      <strong className={r.readingScore >= 0 ? "text-emerald-700" : "text-rose-600"}>
                        {r.readingScore > 0 ? `+${r.readingScore}` : r.readingScore}
                      </strong>{" "}
                      / {r.maxReadingScore}
                    </span>
                    <span className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-[#1f1930] ring-1 ring-[#e2e8f0]">
                      Reasoning:{" "}
                      <strong className="text-[#0d9488]">
                        {r.reasoningScore > 0 ? `+${r.reasoningScore}` : r.reasoningScore}
                      </strong>{" "}
                      / {r.maxReasoningScore}
                    </span>
                    <span className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-[#1f1930] ring-1 ring-[#e2e8f0]">
                      Round P&amp;L:{" "}
                      <strong
                        className={
                          r.roundProfit > 0
                            ? "text-emerald-700"
                            : r.roundProfit < 0
                              ? "text-rose-600"
                              : "text-[#1f1930]"
                        }
                      >
                        {formatSignedInr(r.roundProfit)}
                      </strong>
                    </span>
                    <span className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-[#1f1930] ring-1 ring-[#e2e8f0]">
                      Cash After Round: <strong>{formatInr(r.cashAfter)}</strong>
                    </span>
                  </div>

                  {/* Your Holdings Dropdown Button */}
                  <button
                    type="button"
                    onClick={() => toggleHoldings(roundKey)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#7c3aed] bg-white px-3.5 py-1.5 text-xs font-bold text-[#5b21b6] shadow-xs transition hover:bg-[#f3e8ff]"
                  >
                    <span>
                      Your Holdings ({holdingEntries.length} sectors)
                    </span>
                    <span>{isHoldingsOpen ? "▲" : "▼"}</span>
                  </button>
                </div>

                {/* Expandable Your Holdings Panel */}
                {isHoldingsOpen && (
                  <div className="border-b border-[#e5e1f0] bg-[#fcfaff] px-4 py-3">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#5b21b6]">
                      Exact Holdings at End of {roundTitle}
                    </p>
                    {holdingEntries.length === 0 ? (
                      <p className="text-xs text-[#64748b]">No holdings held at the end of this round (100% cash).</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#e2e8f0] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                              <th className="py-1.5 pr-4">Sector</th>
                              <th className="py-1.5 pr-4">Units Held</th>
                              <th className="py-1.5 pr-4">Price After {roundTitle}</th>
                              <th className="py-1.5 pr-4">Holding Value</th>
                              <th className="py-1.5">% of Fund</th>
                            </tr>
                          </thead>
                          <tbody>
                            {holdingEntries.map(([sectorId, h]) => {
                              const pct =
                                roundFundTotal > 0 ? ((h.value / roundFundTotal) * 100).toFixed(1) : "0.0";
                              return (
                                <tr key={sectorId} className="border-b border-[#f1f5f9] last:border-b-0">
                                  <td className="py-1.5 pr-4 font-semibold text-[#1f1930]">{sectorId}</td>
                                  <td className="py-1.5 pr-4 font-medium">{h.units}</td>
                                  <td className="py-1.5 pr-4">{formatInr(h.priceAfter)}</td>
                                  <td className="py-1.5 pr-4 font-semibold text-[#1f1930]">{formatInr(h.value)}</td>
                                  <td className="py-1.5 font-medium text-[#5b21b6]">{pct}%</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* 50% / 50% Side-by-Side Tables: Trader's Log | Trader's Desk */}
                <div className="grid grid-cols-1 divide-y divide-[#e5e1f0] xl:grid-cols-2 xl:divide-x xl:divide-y-0">
                  {/* Left 50%: Trader's Log Table */}
                  <div className="p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5b21b6]">
                        Trader&apos;s Log — Calls &amp; Score Impact
                      </h3>
                      <span className="text-[11px] font-medium text-[#64748b]">
                        News: {r.newsIds.length > 0 ? r.newsIds.join(", ") : "—"}
                      </span>
                    </div>
                    {r.logEntries.length === 0 ? (
                      <p className="text-xs text-[#64748b]">No calls recorded for this round.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                              <th className="px-2 py-2">News</th>
                              <th className="px-2 py-2">Sector</th>
                              <th className="px-2 py-2">Call</th>
                              <th className="px-2 py-2">Type / Reason</th>
                              <th className="px-2 py-2 text-right">Read Δ</th>
                              <th className="px-2 py-2 text-right">Reason Δ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.logEntries.map((log) => {
                              if (log.sittingOutReason) {
                                return (
                                  <tr key={`${log.newsId}-sitout`} className="border-b border-[#f1f5f9]">
                                    <td className="px-2 py-2 font-bold text-[#5b21b6]">{log.newsId}</td>
                                    <td className="px-2 py-2 text-[#64748b]">All Sectors</td>
                                    <td className="px-2 py-2">
                                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                        SIT OUT
                                      </span>
                                    </td>
                                    <td className="px-2 py-2 text-[#334155]">{log.sittingOutReason}</td>
                                    <td
                                      className={`px-2 py-2 text-right font-bold ${
                                        log.readingDelta > 0
                                          ? "text-emerald-600"
                                          : log.readingDelta < 0
                                            ? "text-rose-600"
                                            : "text-[#64748b]"
                                      }`}
                                    >
                                      {log.readingDelta > 0 ? `+${log.readingDelta}` : log.readingDelta}
                                    </td>
                                    <td className="px-2 py-2 text-right font-bold text-[#0d9488]">
                                      {log.reasoningDelta > 0 ? `+${log.reasoningDelta}` : log.reasoningDelta}
                                    </td>
                                  </tr>
                                );
                              }
                              if (log.calls.length === 0) {
                                return (
                                  <tr key={`${log.newsId}-none`} className="border-b border-[#f1f5f9]">
                                    <td className="px-2 py-2 font-bold text-[#5b21b6]">{log.newsId}</td>
                                    <td colSpan={3} className="px-2 py-2 text-[#94a3b8]">
                                      No call marked
                                    </td>
                                    <td className="px-2 py-2 text-right font-bold text-[#64748b]">
                                      {log.readingDelta}
                                    </td>
                                    <td className="px-2 py-2 text-right font-bold text-[#64748b]">
                                      {log.reasoningDelta}
                                    </td>
                                  </tr>
                                );
                              }
                              return log.calls.map((c) => (
                                <tr key={`${log.newsId}-${c.sectorId}`} className="border-b border-[#f1f5f9]">
                                  <td className="px-2 py-2 font-bold text-[#5b21b6]">{log.newsId}</td>
                                  <td className="px-2 py-2 font-semibold text-[#1f1930]">{c.sectorId}</td>
                                  <td className="px-2 py-2">
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        c.direction === "up"
                                          ? "bg-emerald-100 text-emerald-700"
                                          : "bg-rose-100 text-rose-700"
                                      }`}
                                    >
                                      {c.direction === "up" ? "▲ UP" : "▼ DOWN"}
                                    </span>
                                  </td>
                                  <td className="px-2 py-2 text-[#334155]">{c.effect}</td>
                                  <td
                                    className={`px-2 py-2 text-right font-bold ${
                                      c.readingDelta > 0
                                        ? "text-emerald-600"
                                        : c.readingDelta < 0
                                          ? "text-rose-600"
                                          : "text-[#64748b]"
                                    }`}
                                  >
                                    {c.readingDelta > 0 ? `+${c.readingDelta}` : c.readingDelta}
                                  </td>
                                  <td
                                    className={`px-2 py-2 text-right font-bold ${
                                      c.reasoningDelta > 0 ? "text-[#0d9488]" : "text-[#64748b]"
                                    }`}
                                  >
                                    {c.reasoningDelta > 0 ? `+${c.reasoningDelta}` : c.reasoningDelta}
                                  </td>
                                </tr>
                              ));
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Right 50%: Trader's Desk & Reveal Table */}
                  <div className="p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0d9488]">
                        Trader&apos;s Desk &amp; Reveal — Trades &amp; Exact Profit
                      </h3>
                      <span className="text-[11px] font-semibold text-[#1f1930]">
                        Invested: {formatInr(r.totalInvested)}
                      </span>
                    </div>
                    {r.trades.length === 0 ? (
                      <p className="text-xs text-[#64748b]">No trades or active holdings in this round.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                              <th className="px-2 py-2">Sector</th>
                              <th className="px-2 py-2">Action</th>
                              <th className="px-2 py-2 text-right">1-Unit Price</th>
                              <th className="px-2 py-2 text-right">Qty</th>
                              <th className="px-2 py-2 text-right">Total Invested</th>
                              <th className="px-2 py-2 text-right">Move %</th>
                              <th className="px-2 py-2 text-right">Profit (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.trades.map((tr) => {
                              const qty =
                                tr.deltaUnits !== 0 ? Math.abs(tr.deltaUnits) : tr.unitsAfter;
                              return (
                                <tr key={tr.sectorId} className="border-b border-[#f1f5f9]">
                                  <td className="px-2 py-2 font-semibold text-[#1f1930]">
                                    {tr.sectorId}
                                  </td>
                                  <td className="px-2 py-2">
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                        tr.deltaUnits > 0
                                          ? "bg-emerald-100 text-emerald-700"
                                          : tr.deltaUnits < 0
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-slate-100 text-slate-700"
                                      }`}
                                    >
                                      {tr.deltaUnits > 0
                                        ? "BUY"
                                        : tr.deltaUnits < 0
                                          ? "SELL"
                                          : "HELD"}
                                    </span>
                                  </td>
                                  <td className="px-2 py-2 text-right">{formatInr(tr.unitPrice)}</td>
                                  <td className="px-2 py-2 text-right font-semibold">{qty}</td>
                                  <td className="px-2 py-2 text-right font-medium">
                                    {tr.totalInvested !== 0 ? formatInr(tr.totalInvested) : "—"}
                                  </td>
                                  <td
                                    className={`px-2 py-2 text-right font-bold ${
                                      tr.movePct > 0
                                        ? "text-emerald-600"
                                        : tr.movePct < 0
                                          ? "text-rose-600"
                                          : "text-[#64748b]"
                                    }`}
                                  >
                                    {tr.movePct > 0 ? `+${tr.movePct}%` : `${tr.movePct}%`}
                                  </td>
                                  <td
                                    className={`px-2 py-2 text-right font-bold ${
                                      tr.profit > 0
                                        ? "text-emerald-600"
                                        : tr.profit < 0
                                          ? "text-rose-600"
                                          : "text-[#64748b]"
                                    }`}
                                  >
                                    {formatSignedInr(tr.profit)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
