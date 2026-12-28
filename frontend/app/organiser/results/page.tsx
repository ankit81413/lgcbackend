"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

interface ResultRow {
  id: string;
  kind: "team";
  name: string;
  typeLabel: string;
  room: string;
  status: string;
  updatedAt: string;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "Completed":
    case "Finished":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "Playing":
    case "Live":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "Left":
      return "border-rose-200 bg-rose-50 text-rose-700";
    case "Expired":
      return "border-slate-300 bg-slate-100 text-slate-600";
    default:
      return "border-purple-200 bg-purple-50 text-[#5b21b6]";
  }
}

export default function OrganiserResultsPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void apiFetch<{ success: boolean; results: ResultRow[] }>(
      "/organiser/results",
    )
      .then((data) => setResults(data.results ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section>
      <h1 className="mb-5 text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
        Results
      </h1>
      <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                <th className="px-4 py-3">Game</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Room</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-[#726b80]"
                  >
                    Loading results...
                  </td>
                </tr>
              ) : results.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-[#726b80]"
                  >
                    No games played yet.
                  </td>
                </tr>
              ) : (
                results.map((row) => (
                  <tr key={row.id} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {row.name}
                    </td>
                    <td className="px-3 py-3.5">
                      <span className="inline-flex items-center rounded-md bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-[#5b21b6]">
                        {row.typeLabel}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 text-[#5d556b]">{row.room}</td>
                    <td className="px-3 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/organiser/results/${encodeURIComponent(row.id)}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#d8ccf2] bg-[#f8f5ff] px-3 py-1 text-xs font-semibold text-[#5b21b6] transition hover:bg-[#efe8ff]"
                      >
                        Result →
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
