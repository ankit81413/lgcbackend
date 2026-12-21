"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";

interface LiveGameSummary {
  id: string;
  name: string;
  room: string;
  startsAt: string;
  teamsCount?: number;
  status: string;
}

export default function OrganiserLiveIndexPage() {
  const router = useRouter();
  const [games, setGames] = useState<LiveGameSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void apiFetch<{
      success: boolean;
      games: LiveGameSummary[];
    }>("/organiser/live")
      .then((data) => {
        if (!active) return;
        const now = Date.now();
        const activeOrLive = data.games.filter(
          (g) =>
            g.status !== "Finished" &&
            (g.status === "Live" || new Date(g.startsAt).getTime() <= now),
        );

        if (activeOrLive.length === 1) {
          router.replace(`/organiser/live/${activeOrLive[0].id}`);
          return;
        }

        setGames(
          activeOrLive.length > 0
            ? activeOrLive
            : data.games.filter((g) => g.status !== "Finished"),
        );
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white p-8 text-center text-sm text-[#726b80]">
        Loading live games...
      </section>
    );
  }

  if (games.length === 0) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white p-8 text-center shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <h1 className="mb-2 text-xl font-bold text-[#1f1930]">
          Live status board
        </h1>
        <p className="mb-4 text-sm text-[#726b80]">
          No live or scheduled games yet. Schedule a game first to monitor
          teams live.
        </p>
        <Link
          href="/organiser/schedule"
          className="inline-block rounded-lg bg-[#ff8238] px-4 py-2 text-xs font-bold text-[#221610] hover:bg-[#f47324]"
        >
          Schedule a game
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
            Live games
          </h1>
          <p className="mt-1 text-xs text-[#726b80]">
            Select a game below to open its live status board.
          </p>
        </div>
        <Link
          href="/organiser/scheduled-games"
          className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
        >
          View all scheduled games →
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
              {games.map((game) => {
                const isLive =
                  game.status === "Live" ||
                  new Date(game.startsAt).getTime() <= nowMs;
                return (
                  <tr key={game.id} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {game.name}
                    </td>
                    <td className="px-4 py-3.5 text-[#5d556b]">{game.room}</td>
                    <td className="px-4 py-3.5 text-[#5d556b]">
                      {new Date(game.startsAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      {game.teamsCount ?? "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${
                          isLive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-purple-200 bg-purple-50 text-purple-700"
                        }`}
                      >
                        {isLive ? "Live" : "Scheduled"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <Link
                        href={`/organiser/live/${game.id}`}
                        className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
                      >
                        View live →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
