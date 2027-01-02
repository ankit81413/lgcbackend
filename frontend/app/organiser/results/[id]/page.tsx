"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "../../../lib/api";

interface TeamRowDetail {
  teamId: string;
  teamName: string;
  captainName: string;
  joined: boolean;
  completed: boolean;
  status: string;
  readingPercentage: number | null;
  returnPercentage: number | null;
  archetype: string | null;
  finishedAt: string | null;
}

interface TeamResultDetail {
  id: string;
  gameName: string;
  organiserName: string;
  room: string;
  date: string;
  teamsCount: number;
  status: string;
  bestMarketRead: { teamName: string; readingPercentage: number } | null;
  moneyChampion: { teamName: string; returnPercentage: number } | null;
  teams: TeamRowDetail[];
}

interface ResultResponse {
  success: boolean;
  kind: "team";
  result: TeamResultDetail;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatReturn(val: number): string {
  return `${val > 0 ? "+" : ""}${val.toFixed(1)}%`;
}

export default function OrganiserResultDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? decodeURIComponent(params.id) : "";
  const [data, setData] = useState<ResultResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void apiFetch<ResultResponse>(`/organiser/results/${encodeURIComponent(id)}`)
      .then((res) => setData(res))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load result"),
      );
  }, [id]);

  if (error) {
    return (
      <section className="space-y-4">
        <Link
          href="/organiser/results"
          className="inline-block text-xs font-semibold text-[#5b21b6] hover:underline"
        >
          ← Back to Results
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="py-10 text-sm text-[#726b80]">
        Loading result...
      </section>
    );
  }

  const g = data.result;

  const downloadTeamCsv = () => {
    const header = [
      "Team",
      "Reading %",
      "Return %",
      "Archetype",
      "Status",
      "Finished",
    ];
    const rows = g.teams.map((t) =>
      t.joined
        ? [
            t.teamName,
            `${t.readingPercentage ?? 0}%`,
            formatReturn(t.returnPercentage ?? 0),
            t.archetype ?? "—",
            t.status,
            formatTime(t.finishedAt),
          ]
        : [t.teamName, "Didn't join", "", "", "", ""],
    );
    const csv = [header, ...rows]
      .map((line) =>
        line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${g.gameName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-5">
      <div>
        <Link
          href="/organiser/results"
          className="mb-1 inline-block text-xs font-semibold text-[#5b21b6] hover:underline"
        >
          ← Back to Results
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#6b7280]">
              {g.room} · {formatDate(g.date)} · {g.teamsCount} teams
            </p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
              {g.gameName} — Results
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/organiser/results/${encodeURIComponent(id)}/detailed`}
              className="cursor-pointer rounded-lg border border-[#7c3aed] bg-white px-4 py-2 text-xs font-semibold text-[#5b21b6] transition hover:bg-[#f5f3ff]"
            >
              Download all team reports
            </Link>
            <button
              type="button"
              onClick={downloadTeamCsv}
              className="cursor-pointer rounded-lg border border-[#cbd5e1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] transition hover:bg-[#f8fafc]"
            >
              Quick CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="cursor-pointer rounded-lg bg-[#fb923c] px-4 py-2 text-xs font-semibold text-[#1f1930] transition hover:bg-[#f97316]"
            >
              Download certificates
            </button>
          </div>
        </div>
      </div>

      {/* Two Summary Squares */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border-2 border-[#0d9488] bg-white px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0d9488]">
            BEST MARKET READ · THE BOARD
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#1f1930]">
            {g.bestMarketRead?.teamName ?? "—"}
          </p>
          <p className="mt-1 text-xs font-medium text-[#475569]">
            Reading score{" "}
            <strong className="font-bold text-[#1f1930]">
              {g.bestMarketRead ? `${g.bestMarketRead.readingPercentage}%` : "—"}
            </strong>
          </p>
        </div>

        <div className="rounded-xl border-2 border-[#ca8a04] bg-white px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#b45309]">
            MONEY CHAMPION · THE INVESTORS
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#1f1930]">
            {g.moneyChampion?.teamName ?? "—"}
          </p>
          <p className="mt-1 text-xs font-medium text-[#475569]">
            Return{" "}
            <strong className="font-bold text-[#1f1930]">
              {g.moneyChampion
                ? formatReturn(g.moneyChampion.returnPercentage)
                : "—"}
            </strong>
          </p>
        </div>
      </div>

      {/* Teams Table */}
      <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                <th className="px-4 py-3">Team</th>
                <th className="px-3 py-3">Reading %</th>
                <th className="px-3 py-3">Return %</th>
                <th className="px-3 py-3">Archetype</th>
                <th className="px-3 py-3">Finished</th>
                <th className="px-4 py-3">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
              {g.teams.map((t) =>
                !t.joined ? (
                  <tr key={t.teamId} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {t.teamName}
                    </td>
                    <td colSpan={5} className="px-3 py-3.5 text-[#9ca3af]">
                      Didn&apos;t join
                    </td>
                  </tr>
                ) : (
                  <tr key={t.teamId} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {t.teamName}
                    </td>
                    <td className="px-3 py-3.5 tabular-nums">
                      {t.readingPercentage}%
                    </td>
                    <td
                      className={`px-3 py-3.5 font-semibold tabular-nums ${
                        (t.returnPercentage ?? 0) < 0
                          ? "text-rose-600"
                          : "text-emerald-600"
                      }`}
                    >
                      {formatReturn(t.returnPercentage ?? 0)}
                    </td>
                    <td className="px-3 py-3.5 text-[#475569]">{t.archetype}</td>
                    <td className="px-3 py-3.5 text-[#5d556b]">
                      {t.completed ? formatTime(t.finishedAt) : t.status}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="cursor-pointer font-semibold text-[#6d28d9] underline hover:text-[#4c1d95]"
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
