"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../../lib/api";

interface LiveTeamRow {
  id: string;
  teamName: string;
  captainName: string;
  captainPhone: string;
  status: string;
  currentRound?: number;
}

interface ActiveLiveGame {
  id: string;
  name: string;
  room: string;
  startsAt: string;
  status: string;
  teams: LiveTeamRow[];
}

const STATUS_BADGE_STYLES: Record<string, string> = {
  Playing: "border-purple-200 bg-purple-50 text-purple-700",
  Ready: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Completed: "border-sky-200 bg-sky-50 text-sky-700",
  Finished: "border-sky-200 bg-sky-50 text-sky-700",
  Left: "border-amber-200 bg-amber-50 text-amber-800",
  "Not logged in": "border-rose-200 bg-rose-50 text-rose-700",
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function OrganiserLiveDetailPage() {
  const params = useParams<{ id: string }>();
  const gameId = params?.id;

  const [activeGame, setActiveGame] = useState<ActiveLiveGame | null>(null);
  const [totalLiveGames, setTotalLiveGames] = useState(0);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!gameId) return;
    let active = true;

    const loadLive = () => {
      void apiFetch<{
        success: boolean;
        games: Array<{ id: string; status: string; startsAt: string }>;
        activeGame: ActiveLiveGame | null;
      }>(`/organiser/live?gameId=${encodeURIComponent(gameId)}`)
        .then((data) => {
          if (!active) return;
          const liveOnlyCount = data.games.filter(
            (g) => g.status === "Live",
          ).length;
          const activeOrUpcomingCount = data.games.filter(
            (g) => g.status === "Live" || g.status === "Scheduled",
          ).length;
          const liveGamesCount =
            liveOnlyCount > 0 ? liveOnlyCount : activeOrUpcomingCount;
          setActiveGame(data.activeGame);
          setTotalLiveGames(liveGamesCount);
        })
        .catch(() => {
          // Ignore transient poll errors (e.g. server restart)
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    loadLive();
    const poller = setInterval(loadLive, 5000);
    return () => {
      active = false;
      clearInterval(poller);
    };
  }, [gameId]);

  const counts = useMemo(() => {
    if (!activeGame) {
      return { total: 0, joined: 0, notJoined: 0, finished: 0 };
    }
    const total = activeGame.teams.length;
    const notJoined = activeGame.teams.filter(
      (t) => t.status === "Not logged in",
    ).length;
    const finished = activeGame.teams.filter(
      (t) => t.status === "Completed" || t.status === "Finished",
    ).length;
    const joined = total - notJoined;
    return { total, joined, notJoined, finished };
  }, [activeGame]);

  if (loading) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white p-8 text-center text-sm text-[#726b80]">
        Loading live status board...
      </section>
    );
  }

  if (!activeGame) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white p-8 text-center shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <h1 className="mb-2 text-xl font-bold text-[#1f1930]">
          Game not found
        </h1>
        <Link
          href="/organiser/scheduled-games"
          className="inline-block rounded-lg bg-[#6330c7] px-4 py-2 text-xs font-bold text-white hover:bg-[#5224ad]"
        >
          Back to scheduled games
        </Link>
      </section>
    );
  }

  const startMs = new Date(activeGame.startsAt).getTime();
  const entryCloseMs = startMs + 15 * 60 * 1000;
  const hasStarted = nowMs >= startMs;
  const entryClosed = nowMs >= entryCloseMs;
  const startTimeLabel = new Date(activeGame.startsAt).toLocaleTimeString(
    "en-IN",
    { hour: "2-digit", minute: "2-digit" },
  );
  const dateLabel = new Date(activeGame.startsAt).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <section className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {totalLiveGames > 1 && (
            <Link
              href="/organiser/live"
              className="mb-1 inline-block text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
            >
              ← All live games
            </Link>
          )}
          <p className="text-xs font-medium text-[#726b80]">
            {activeGame.room} · {dateLabel}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
            {activeGame.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasStarted ? (
            <>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                LIVE · started {startTimeLabel}
              </span>
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                {entryClosed
                  ? "Entry closed"
                  : `Entry closes in ${formatCountdown(entryCloseMs - nowMs)}`}
              </span>
            </>
          ) : (
            <>
              <span className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-[#6330c7]">
                Starts at {startTimeLabel} (in{" "}
                {formatCountdown(startMs - nowMs)})
              </span>
              <Link
                href="/organiser/schedule"
                className="rounded-lg border border-[#dcd6e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f1930] hover:bg-[#faf8ff]"
              >
                Change start time
              </Link>
            </>
          )}
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <p className="mb-1 text-xs font-medium text-[#726b80]">
            Teams in game
          </p>
          <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
            {counts.joined} of {counts.total}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <p className="mb-1 text-xs font-medium text-[#726b80]">
            Not joined yet
          </p>
          <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
            {counts.notJoined}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <p className="mb-1 text-xs font-medium text-[#726b80]">Finished</p>
          <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
            {counts.finished}
          </p>
        </div>

        <div className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <p className="mb-1 text-xs font-medium text-[#726b80]">Results</p>
          <p className="mt-1.5 text-sm font-bold text-[#1f1930]">
            {counts.finished === counts.total && counts.total > 0
              ? "Ready"
              : "When all teams finish"}
          </p>
        </div>
      </div>

      {/* Teams Status Table */}
      <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Captain</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
              {activeGame.teams.map((team) => {
                const badgeClass =
                  STATUS_BADGE_STYLES[team.status] ??
                  STATUS_BADGE_STYLES["Not logged in"];

                const roundNum = Math.min(
                  5,
                  Math.max(1, team.currentRound ?? 1),
                );
                const progressText =
                  team.status === "Completed" || team.status === "Finished"
                    ? "Round 5 of 5"
                    : team.status === "Ready"
                      ? "Done How to Play, entering now"
                      : team.status === "Playing" || team.status === "Left"
                        ? `Round ${roundNum} of 5`
                        : hasStarted
                          ? entryClosed
                            ? "Entry locked"
                            : `Locks out in ${formatCountdown(entryCloseMs - nowMs)}`
                          : `Starts at ${startTimeLabel}`;

                return (
                  <tr key={team.id} className="hover:bg-[#faf8ff]">
                    <td className="px-4 py-3.5 font-semibold text-[#1f1930]">
                      {team.teamName}
                    </td>
                    <td className="px-4 py-3.5 text-[#5d556b]">
                      {team.captainName} · {team.captainPhone || "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                      >
                        {team.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[#5d556b]">
                      {progressText}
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
