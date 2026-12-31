"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

interface ScheduledGame {
  id: string;
  name: string;
  room: string;
  starts: string;
  teams: number;
  status: "Scheduled" | "Finished" | "Live";
}

export default function OrganiserScheduledGamesPage() {
  const [games, setGames] = useState<ScheduledGame[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void apiFetch<{
      success: boolean;
      scheduledGames: ScheduledGame[];
    }>("/organiser/dashboard")
      .then((data) => {
        if (active) setGames(data.scheduledGames);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
            Scheduled games
          </h1>
          <p className="mt-1 text-xs text-[#726b80]">
            All scheduled tournaments ({games.length})
          </p>
        </div>

        <Link
          href="/organiser/schedule"
          className="rounded-lg bg-[#ff8238] px-4 py-2 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324]"
        >
          + Schedule a game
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
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-[#726b80]"
                  >
                    Loading scheduled games...
                  </td>
                </tr>
              ) : games.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-[#726b80]"
                  >
                    No scheduled games yet.
                  </td>
                </tr>
              ) : (
                games.map((game) => (
                  <tr key={game.id} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {game.name}
                    </td>
                    <td className="px-4 py-3.5 text-[#5d556b]">{game.room}</td>
                    <td className="px-4 py-3.5 text-[#5d556b]">
                      {game.starts}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">{game.teams}</td>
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
  );
}
