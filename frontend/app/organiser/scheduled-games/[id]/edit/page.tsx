"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { apiFetch } from "../../../../lib/api";
import { isValidName } from "../../../../lib/validation";

interface TeamOption {
  id: string;
  name: string;
  captainName: string;
}

interface ScheduledGameDetail {
  id: string;
  name: string;
  room: string;
  startsAt: string;
  status: string;
  teamIds: string[];
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function toLocalTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

export default function EditScheduledGamePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const gameId = typeof params?.id === "string" ? params.id : "";

  const [loading, setLoading] = useState(true);
  const [availableCount, setAvailableCount] = useState(0);
  const [rooms, setRooms] = useState<string[]>([]);
  const [roomBalances, setRoomBalances] = useState<Record<string, number>>({});
  const [teams, setTeams] = useState<TeamOption[]>([]);

  const [originalRoom, setOriginalRoom] = useState("Room 1");
  const [originalTeamCount, setOriginalTeamCount] = useState(0);
  const [originalStartsAt, setOriginalStartsAt] = useState("");
  const [gameStatus, setGameStatus] = useState("Scheduled");

  const [gameName, setGameName] = useState("");
  const [room, setRoom] = useState("Room 1");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!gameId) return;
    let active = true;
    setLoading(true);
    void Promise.all([
      apiFetch<{
        success: boolean;
        scheduledGame: ScheduledGameDetail;
      }>(`/organiser/schedule/${encodeURIComponent(gameId)}`),
      apiFetch<{
        success: boolean;
        stats: {
          availableToAssign: number;
          rooms: string[];
          roomBalances?: Record<string, number>;
        };
      }>("/organiser/dashboard"),
      apiFetch<{
        success: boolean;
        teams: TeamOption[];
      }>("/organiser/teams"),
    ])
      .then(([gameData, dashData, teamsData]) => {
        if (!active) return;
        const g = gameData.scheduledGame;
        setGameName(g.name);
        setRoom(g.room);
        setOriginalRoom(g.room);
        setOriginalTeamCount(g.teamIds.length);
        setOriginalStartsAt(g.startsAt);
        setGameStatus(g.status);
        setDate(toLocalDateInput(g.startsAt));
        setStartTime(toLocalTimeInput(g.startsAt));
        setSelectedTeamIds(g.teamIds);

        setAvailableCount(dashData.stats.availableToAssign);
        setRooms(dashData.stats.rooms);
        setRoomBalances(dashData.stats.roomBalances ?? {});
        setTeams(teamsData.teams);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load scheduled game",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gameId]);

  function toggleTeam(teamId: string) {
    setError("");
    setSelectedTeamIds((prev) => {
      if (prev.includes(teamId)) {
        return prev.filter((id) => id !== teamId);
      }
      if (prev.length >= 10) {
        setError("A game can have at most 10 teams");
        return prev;
      }
      return [...prev, teamId];
    });
  }

  const baseRoomAvailable =
    rooms.length > 0 ? (roomBalances[room] ?? availableCount) : availableCount;
  const roomAvailable =
    room === originalRoom
      ? baseRoomAvailable + originalTeamCount
      : baseRoomAvailable;
  const selectedCount = selectedTeamIds.length;
  const remaining = roomAvailable - selectedCount;
  const exceedsLimit = selectedCount > roomAvailable;
  const tooFewTeams = selectedCount > 0 && selectedCount < 2;

  async function handleUpdateGame(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!isValidName(gameName)) {
      setError("Game name must be at least 2 characters");
      return;
    }
    if (!date || !startTime) {
      setError("Please select both date and start time");
      return;
    }
    if (selectedCount < 2 || selectedCount > 10) {
      setError("Select between 2 and 10 teams for this game");
      return;
    }
    if (exceedsLimit) {
      setError(`Only ${roomAvailable} games available in ${room}`);
      return;
    }

    const combinedDate = new Date(`${date}T${startTime}:00+05:30`);
    if (Number.isNaN(combinedDate.getTime())) {
      setError("Invalid date or start time");
      return;
    }

    const origMs = originalStartsAt ? new Date(originalStartsAt).getTime() : 0;
    const timeChanged =
      !originalStartsAt ||
      Math.abs(combinedDate.getTime() - origMs) > 60_000;
    if (timeChanged && combinedDate.getTime() <= Date.now()) {
      setError("Start time cannot be in the past");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/organiser/schedule/${encodeURIComponent(gameId)}`, {
        method: "PUT",
        body: JSON.stringify({
          name: gameName.trim(),
          room,
          startsAt: combinedDate.toISOString(),
          teamIds: selectedTeamIds,
        }),
      });
      router.push("/organiser/scheduled-games");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update scheduled game",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <section className="rounded-xl border border-[#e6e1ed] bg-white px-5 py-8 text-center text-xs text-[#726b80]">
        Loading scheduled game...
      </section>
    );
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
            Edit scheduled game
          </h1>
          <p className="mt-0.5 text-xs text-[#726b80]">
            Status: <span className="font-semibold text-[#1f1930]">{gameStatus}</span>
          </p>
        </div>
        <Link
          href="/organiser/scheduled-games"
          className="text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
        >
          ← Back to scheduled games
        </Link>
      </div>

      <form
        onSubmit={handleUpdateGame}
        className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
      >
        <div className="space-y-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="space-y-4 rounded-xl border border-[#e6e1ed] bg-white p-5 shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Game name <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                required
                minLength={2}
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                placeholder="e.g. Class 11 A — Finance week"
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                Room
              </span>
              <select
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
              >
                {rooms.length > 0 ? (
                  rooms.map((r) => {
                    const avail =
                      r === originalRoom
                        ? (roomBalances[r] ?? availableCount) + originalTeamCount
                        : (roomBalances[r] ?? availableCount);
                    return (
                      <option key={r} value={r}>
                        {r} — {avail} games available
                      </option>
                    );
                  })
                ) : (
                  <option value={room}>{room}</option>
                )}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                  Date <span className="text-rose-500">*</span>
                </span>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                  Start time <span className="text-rose-500">*</span>
                </span>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1f1930]">
                Which teams can play?
              </h2>
              <span className="text-xs text-[#726b80]">
                Min 2 · Max 10 teams
              </span>
            </div>

            {teams.length === 0 ? (
              <div className="rounded-xl border border-[#e6e1ed] bg-white px-4 py-6 text-center text-xs text-[#726b80]">
                No teams added yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {teams.map((team) => {
                  const checked = selectedTeamIds.includes(team.id);
                  return (
                    <label
                      key={team.id}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border bg-white px-3.5 py-2.5 transition ${
                        checked
                          ? "border-[#6330c7]/60 bg-[#faf8ff]"
                          : "border-[#e6e1ed] hover:border-[#b9aecb]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTeam(team.id)}
                          className="h-4 w-4 rounded accent-[#6330c7]"
                        />
                        <span className="text-[13px] font-semibold text-[#1f1930]">
                          {team.name}
                        </span>
                      </span>
                      <span className="truncate text-xs text-[#726b80]">
                        {team.captainName}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            <Link
              href="/organiser/teams"
              className="mt-3 inline-block text-xs font-semibold text-[#6330c7] underline underline-offset-2 hover:text-[#4b1fa3]"
            >
              + Add another team
            </Link>
          </div>
        </div>

        <aside className="rounded-xl border-[1.5px] border-[#f2994a] bg-white p-5 shadow-[0_1px_4px_rgba(242,153,74,0.08)]">
          <p className="mb-1 text-xs font-medium text-[#726b80]">
            This game uses
          </p>
          <p className="text-2xl font-bold tracking-tight text-[#1f1930]">
            {selectedCount} {selectedCount === 1 ? "game" : "games"}{" "}
            <span className="text-xs font-normal text-[#5d556b]">
              of {roomAvailable} available
            </span>
          </p>
          <p
            className={`mt-1 text-xs ${
              exceedsLimit || tooFewTeams
                ? "font-semibold text-rose-600"
                : "text-[#726b80]"
            }`}
          >
            {exceedsLimit
              ? `Exceeds available balance by ${Math.abs(remaining)}.`
              : tooFewTeams
                ? "Select at least 2 teams."
                : `${remaining} left after this.`}
          </p>

          <button
            type="submit"
            disabled={
              submitting ||
              gameStatus === "Finished" ||
              selectedCount < 2 ||
              selectedCount > 10 ||
              exceedsLimit
            }
            className="mt-4 w-full rounded-lg bg-[#ff8238] py-2.5 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save changes"}
          </button>
        </aside>
      </form>
    </section>
  );
}
