"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

interface ResultRow {
  id: string;
  name: string;
  room: string;
  games: number;
  played: number;
}

export default function AdminResultsPage() {
  const [entries, setEntries] = useState<ResultRow[]>([]);

  useEffect(() => {
    void apiFetch<{ success: boolean; entries: ResultRow[] }>(
      "/admin/summary",
    ).then((data) => setEntries(data.entries));
  }, []);

  return (
    <section>
      <h1 className="mb-5 text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
        Results
      </h1>
      <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                <th className="px-4 py-3">Name</th>
                <th className="px-3 py-3">Room</th>
                <th className="px-3 py-3 text-right">Games played</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
              {entries.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-sm text-[#726b80]"
                  >
                    No completed games yet.
                  </td>
                </tr>
              ) : (
                entries.map((row) => (
                  <tr key={row.id} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {row.name}
                    </td>
                    <td className="px-3 py-3.5 text-[#5d556b]">{row.room}</td>
                    <td className="px-3 py-3.5 text-right tabular-nums">
                      {row.played} / {row.games}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          row.played > 0
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {row.played > 0 ? "Completed" : "Pending"}
                      </span>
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
