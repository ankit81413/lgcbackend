"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "../lib/api";

interface ScheduledGame {
  id: string;
  name: string;
  room: string;
  starts: string;
  teams: number;
  status: "Scheduled" | "Finished" | "Live";
}

interface PaymentRecord {
  id: string;
  date: string;
  room: string;
  games: number;
  amount: number;
  paidVia: string;
  reference: string;
}

interface DashboardStats {
  allocatedToYou: number;
  assignedToScheduledGames: number;
  availableToAssign: number;
  scheduledGamesCount: number;
  rooms: string[];
}

export default function OrganiserDashboardPage() {
  const [stats, setStats] = useState<DashboardStats>({
    allocatedToYou: 0,
    assignedToScheduledGames: 0,
    availableToAssign: 0,
    scheduledGamesCount: 0,
    rooms: [],
  });
  const [games, setGames] = useState<ScheduledGame[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  useEffect(() => {
    void apiFetch<{
      success: boolean;
      stats: DashboardStats;
      scheduledGames: ScheduledGame[];
      payments: PaymentRecord[];
    }>("/organiser/dashboard").then((dashboard) => {
      setStats(dashboard.stats);
      setGames(dashboard.scheduledGames);
      setPayments(dashboard.payments);
    });
  }, []);

  const allocatedCount = stats.allocatedToYou;
  const assignedCount = stats.assignedToScheduledGames;
  const availableCount = Math.max(0, allocatedCount - assignedCount);

  return (
    <div className="space-y-7">
      <section>
        <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
          Your games
        </h1>
        <p className="mt-1 mb-5 text-sm text-[#726b80]">
          One game = one team. A team plays on one laptop with one captain
          login.
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
            <p className="mb-1 text-xs font-medium text-[#726b80]">
              Allocated to you
            </p>
            <p className="text-3xl font-bold tracking-tight text-[#1f1930]">
              {allocatedCount}
            </p>
            <p className="mt-1.5 text-xs text-[#726b80]">
              {stats.rooms.length > 0
                ? stats.rooms.join(", ")
                : "No rooms allocated yet"}
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
            <p className="mb-1 text-xs font-medium text-[#726b80]">
              Assigned to scheduled games
            </p>
            <p className="text-3xl font-bold tracking-tight text-[#1f1930]">
              {assignedCount}
            </p>
            <p className="mt-1.5 text-xs text-[#726b80]">
              {assignedCount} teams across {games.length} games
            </p>
          </div>

          <div className="rounded-xl border-[1.5px] border-[#f2994a] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(242,153,74,0.08)]">
            <p className="mb-1 text-xs font-semibold text-[#9a5b13]">
              Available to assign
            </p>
            <p className="text-3xl font-bold tracking-tight text-[#1f1930]">
              {availableCount}
            </p>
            <p className="mt-1.5 text-xs text-[#726b80]">
              Need more?{" "}
              <Link
                href="/organiser/buygames"
                className="font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
              >
                Contact Little Grey Cells
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            href="/organiser/teams"
            className="rounded-lg border border-[#ded9e7] bg-white px-4 py-2 text-xs font-semibold text-[#1f1930] shadow-xs transition hover:border-[#b9aecb] hover:bg-[#faf8ff]"
          >
            + Add teams
          </Link>
          <Link
            href="/organiser/schedule"
            className="rounded-lg bg-[#ff8238] px-4 py-2 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324]"
          >
            Schedule a game
          </Link>
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#1f1930]">
            Your scheduled games
          </h2>
          <Link
            href="/organiser/scheduled-games"
            className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
          >
            View scheduled games →
          </Link>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                  <th className="px-4 py-3">Game</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Starts</th>
                  <th className="px-4 py-3">Teams</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                {games.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-sm text-[#726b80]"
                    >
                      No scheduled games yet.
                    </td>
                  </tr>
                ) : (
                  games.slice(0, 10).map((game) => (
                    <tr key={game.id} className="hover:bg-[#faf8ff]">
                      <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                        {game.name}
                      </td>
                      <td className="px-4 py-3.5 text-[#5d556b]">
                        {game.room}
                      </td>
                      <td className="px-4 py-3.5 text-[#5d556b]">
                        {game.starts}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">
                        {game.teams}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${
                            game.status === "Finished"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : game.status === "Live"
                                ? "border-amber-200 bg-amber-50 text-amber-700"
                                : "border-purple-200 bg-purple-50 text-purple-700"
                          }`}
                        >
                          {game.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {game.status === "Finished" ? (
                          <Link
                            href="/organiser/results"
                            className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
                          >
                            Results
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6330c7]">
                            <Link
                              href={`/organiser/scheduled-games/${game.id}/edit`}
                              className="underline underline-offset-2 hover:text-[#4b1fa3]"
                            >
                              Edit
                            </Link>
                            <span className="text-[#b9aecb]">·</span>
                            <Link
                              href={`/organiser/live/${game.id}`}
                              className="underline underline-offset-2 hover:text-[#4b1fa3]"
                            >
                              Open
                            </Link>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-base font-bold text-[#1f1930]">Payments</h2>
        <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Games</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                {payments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-sm text-[#726b80]"
                    >
                      No payment or game allocation records yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-[#faf8ff]">
                      <td className="px-4 py-3.5 text-[#5d556b]">
                        {new Date(payment.date).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Asia/Kolkata" })}
                      </td>
                      <td className="px-4 py-3.5 text-[#5d556b]">
                        {payment.room}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">
                        {payment.games}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                        {payment.amount > 0
                          ? `₹${payment.amount.toLocaleString("en-IN")}`
                          : payment.paidVia}
                      </td>
                      <td className="px-4 py-3.5 text-[#5d556b]">
                        {payment.reference}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
                        >
                          Invoice PDF
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-3">
          <Link
            href="/organiser/buygames"
            className="text-base font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
          >
            Buy more games — contact Little Grey Cells
          </Link>
        </p>
      </section>
    </div>
  );
}
