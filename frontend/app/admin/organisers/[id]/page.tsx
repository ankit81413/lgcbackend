"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "../../../lib/api";

interface OrganiserInfo {
  id: string;
  name: string;
  phone: string;
  email: string;
  createdAt: string;
}

interface OrganiserSummary {
  given: number;
  assignedToTeams: number;
  played: number;
  left: number;
}

interface OrganiserTeamRow {
  id: string;
  gameId: string;
  gameName: string;
  room: string;
  startsAt: string;
  teamName: string;
  captainName: string;
  phone: string;
  membersCount: number;
  status: string;
  readingPct: string | null;
  returnPct: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  Played: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Playing: "border-purple-200 bg-purple-50 text-purple-700",
  Left: "border-amber-200 bg-amber-50 text-amber-800",
  "No-show": "border-rose-200 bg-rose-50 text-rose-700",
  Scheduled: "border-indigo-200 bg-indigo-50 text-indigo-700",
};

export default function AdminOrganiserTeamsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const organiserId = params?.id;

  const [organiser, setOrganiser] = useState<OrganiserInfo | null>(null);
  const [summary, setSummary] = useState<OrganiserSummary>({
    given: 0,
    assignedToTeams: 0,
    played: 0,
    left: 0,
  });
  const [rows, setRows] = useState<OrganiserTeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!organiserId) return;
    let active = true;
    setLoading(true);
    void apiFetch<{
      success: boolean;
      organiser: OrganiserInfo;
      summary: OrganiserSummary;
      rows: OrganiserTeamRow[];
    }>(`/admin/organisers/${encodeURIComponent(organiserId)}/teams`)
      .then((data) => {
        if (!active) return;
        setOrganiser(data.organiser);
        setSummary(data.summary);
        setRows(data.rows);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load teams");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organiserId]);

  function handleDownloadCsv() {
    if (!organiser) return;
    const headers = [
      "Game",
      "Date",
      "Team",
      "Captain",
      "Phone",
      "Members",
      "Status",
      "Reading",
      "Return",
    ];
    const csvRows = rows.map((r) => [
      r.gameName,
      new Date(r.startsAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      r.teamName,
      r.captainName,
      r.phone,
      String(r.membersCount),
      r.status,
      r.readingPct ?? "—",
      r.returnPct ?? "—",
    ]);
    const csv = [headers, ...csvRows]
      .map((line) =>
        line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${organiser.name.replace(/\s+/g, "_")}_teams.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white p-8 text-center text-sm text-[#726b80]">
        Loading organiser teams...
      </section>
    );
  }

  if (error || !organiser) {
    return (
      <section className="rounded-xl border border-rose-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-rose-700">
          {error || "Organiser not found"}
        </p>
        <Link
          href="/admin"
          className="mt-3 inline-block text-xs font-semibold text-[#6330c7] underline"
        >
          ← Back to Summary
        </Link>
      </section>
    );
  }

  const sinceDate = new Date(organiser.createdAt).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <section className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-[#726b80]">
        <Link
          href="/admin"
          className="font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
        >
          Summary
        </Link>
        <span>&rsaquo;</span>
        <span>{organiser.name}</span>
      </div>

      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
            {organiser.name}
          </h1>
          <p className="mt-1 text-xs text-[#726b80]">
            {organiser.name} · {organiser.phone} · {organiser.email} · Organiser
            since {sinceDate}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => router.push("/admin")}
            className="cursor-pointer rounded-lg bg-[#ff8238] px-4 py-2 text-xs font-bold text-[#221610] transition hover:bg-[#f47324]"
          >
            Give more games
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="cursor-pointer rounded-lg border border-[#c9b7eb] bg-white px-4 py-2 text-xs font-semibold text-[#6330c7] transition hover:bg-[#f7f4ff]"
          >
            Download results (Excel)
          </button>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {[
          { label: "Given", value: summary.given },
          { label: "Assigned to teams", value: summary.assignedToTeams },
          { label: "Played", value: summary.played },
          { label: "Left", value: summary.left },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]"
          >
            <p className="mb-1 text-xs font-medium text-[#726b80]">
              {card.label}
            </p>
            <p className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="space-y-3">
        <h2 className="text-[15px] font-bold text-[#1f1930]">
          Teams they&apos;ve set up
        </h2>

        <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                  <th className="px-4 py-3">Game</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Captain</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Members</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reading</th>
                  <th className="px-4 py-3">Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-8 text-center text-sm text-[#726b80]"
                    >
                      No teams set up yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const badgeClass =
                      STATUS_STYLES[row.status] ?? STATUS_STYLES.Scheduled;
                    const dateLabel = new Date(
                      row.startsAt,
                    ).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    });
                    return (
                      <tr key={row.id} className="hover:bg-[#faf8ff]">
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.gameName}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {dateLabel}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                          {row.teamName}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.captainName}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.phone}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.membersCount}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.readingPct ?? "—"}
                        </td>
                        <td className="px-4 py-3.5 text-[#5d556b]">
                          {row.returnPct ?? "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
