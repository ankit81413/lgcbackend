"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import {
  isValidEmail,
  isValidName,
  isValidPhone,
  sanitizePhoneInput,
} from "../../lib/validation";

interface DraftMember {
  id: string;
  isCaptain: boolean;
  name: string;
  phone: string;
  email: string;
}

interface TeamEntry {
  id: string;
  name: string;
  captainName: string;
  captainPhone: string;
  captainEmail: string;
  members: string;
  memberNames?: string[];
  memberList: DraftMember[];
  scheduledIn: string | null;
}

interface ExcelGridRow {
  id: string;
  teamName: string;
  captainName: string;
  captainPhone: string;
  captainEmail: string;
  members: string[]; // length 9: Member 2 .. Member 10
}

function parseExcelTextToRows(raw: string): ExcelGridRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  return lines.map((line, idx) => {
    const cols = line.includes("\t")
      ? line.split("\t").map((c) => c.trim())
      : line.split(",").map((c) => c.trim());

    const tName = cols[0] ?? "";
    const cName = cols[1] ?? "";
    const col2 = cols[2] ?? "";
    const col3 = cols[3] ?? "";

    // Support both (Phone, Email) and Excel screenshot order (Email, Phone)
    let cPhone = col2;
    let cEmail = col3;
    if (col2.includes("@") && !col3.includes("@")) {
      cEmail = col2;
      cPhone = col3;
    }

    const restCols = cols.slice(4);
    const expandedMembers: string[] = [];
    for (const cell of restCols) {
      if (!cell) continue;
      if (cell.includes(",") && !line.includes(",")) {
        for (const part of cell.split(",")) {
          const clean = part.trim();
          if (clean) expandedMembers.push(clean);
        }
      } else {
        expandedMembers.push(cell);
      }
    }

    const members = Array.from({ length: 9 }, (_, i) => expandedMembers[i] ?? "");
    return {
      id: `excel-row-${Date.now()}-${idx}`,
      teamName: tName,
      captainName: cName,
      captainPhone: cPhone,
      captainEmail: cEmail,
      members,
    };
  });
}

export default function OrganiserTeamsPage() {
  const [teams, setTeams] = useState<TeamEntry[]>([]);
  const [pasteRowsText, setPasteRowsText] = useState("");
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelRows, setExcelRows] = useState<ExcelGridRow[]>([]);
  const [excelExpanded, setExcelExpanded] = useState(false);
  const [checkedSummary, setCheckedSummary] = useState<{
    ready: ExcelGridRow[];
    fix: Array<{ rowId: string; rowIndex: number; label: string }>;
    skip: Array<{ rowId: string; label: string }>;
  } | null>(null);
  const [savingExcelTeams, setSavingExcelTeams] = useState(false);
  const [bulkError, setBulkError] = useState("");

  // Add a team centered lg modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [captainName, setCaptainName] = useState("");
  const [captainPhone, setCaptainPhone] = useState("");
  const [captainEmail, setCaptainEmail] = useState("");
  const [memberNames, setMemberNames] = useState<string[]>([""]);
  const [addTeamError, setAddTeamError] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);

  // Edit team modal state
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editTeamName, setEditTeamName] = useState("");
  const [editCaptainName, setEditCaptainName] = useState("");
  const [editCaptainPhone, setEditCaptainPhone] = useState("");
  const [editCaptainEmail, setEditCaptainEmail] = useState("");
  const [editMemberNames, setEditMemberNames] = useState<string[]>([""]);
  const [editTeamError, setEditTeamError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Remove team confirmation modal state
  const [teamToRemove, setTeamToRemove] = useState<TeamEntry | null>(null);
  const [removingTeam, setRemovingTeam] = useState(false);

  useEffect(() => {
    let active = true;
    void apiFetch<{ success: boolean; teams: TeamEntry[] }>(
      "/organiser/teams",
    ).then((data) => {
      if (active) setTeams(data.teams);
    });
    return () => {
      active = false;
    };
  }, []);

  function resetAddModal() {
    setTeamName("");
    setCaptainName("");
    setCaptainPhone("");
    setCaptainEmail("");
    setMemberNames([""]);
    setAddTeamError("");
  }

  function handleOpenAddModal() {
    resetAddModal();
    setAddModalOpen(true);
  }

  function populateExcelRowsFromText(text: string): ExcelGridRow[] {
    setBulkError("");
    const parsed = parseExcelTextToRows(text);
    if (parsed.length === 0) {
      setBulkError("Please paste at least 1 row from Excel or Google Sheets.");
      return [];
    }
    const capped = parsed.slice(0, 10);
    setExcelRows(capped);
    if (parsed.length > 10) {
      setBulkError("Maximum 10 teams can be imported at once. Showing first 10 rows.");
    }
    setExcelExpanded(false);
    setCheckedSummary(null);
    return capped;
  }

  function runCheckOnRows(rowsToCheck: ExcelGridRow[]) {
    const existingNames = new Set(teams.map((t) => t.name.trim().toLowerCase()));
    const seenInBatch = new Set<string>();
    const ready: ExcelGridRow[] = [];
    const fix: Array<{ rowId: string; rowIndex: number; label: string }> = [];
    const skip: Array<{ rowId: string; label: string }> = [];

    for (let i = 0; i < rowsToCheck.length; i++) {
      const row = rowsToCheck[i]!;
      const labelName = row.teamName.trim() || `Row ${i + 1}`;
      const lower = row.teamName.trim().toLowerCase();

      if (!isValidName(row.teamName)) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — team name min 2 characters`,
        });
        continue;
      }
      if (existingNames.has(lower) || seenInBatch.has(lower)) {
        skip.push({
          rowId: row.id,
          label: `${row.teamName.trim()} — name already exists`,
        });
        continue;
      }
      if (!isValidName(row.captainName)) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — captain name min 2 characters`,
        });
        continue;
      }
      const phoneTrimmed = row.captainPhone.trim();
      if (!/^\d{10}$/.test(phoneTrimmed)) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — phone has ${phoneTrimmed.length} chars (need 10 digits)`,
        });
        continue;
      }
      if (row.captainEmail.trim().length > 0 && !isValidEmail(row.captainEmail)) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — invalid email format`,
        });
        continue;
      }
      const member2 = (row.members[0] ?? "").trim();
      if (!isValidName(member2)) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — Member 2 name min 2 characters`,
        });
        continue;
      }
      const invalidExtraMember = row.members
        .slice(1)
        .find((m) => m.trim().length > 0 && !isValidName(m));
      if (invalidExtraMember !== undefined) {
        fix.push({
          rowId: row.id,
          rowIndex: i,
          label: `${labelName} — member name min 2 characters`,
        });
        continue;
      }

      seenInBatch.add(lower);
      ready.push(row);
    }

    setCheckedSummary({ ready, fix, skip });
  }

  function handleCheckRows() {
    if (excelRows.length > 0) {
      runCheckOnRows(excelRows);
      return;
    }
    const parsed = populateExcelRowsFromText(pasteRowsText);
    if (parsed.length > 0) {
      runCheckOnRows(parsed);
    }
  }

  function getRowValidation(
    row: ExcelGridRow,
    rowIndex: number,
    allRows: ExcelGridRow[],
  ) {
    const existingNames = new Set(teams.map((t) => t.name.trim().toLowerCase()));
    const teamLower = row.teamName.trim().toLowerCase();
    const duplicateInGrid = allRows.some(
      (r, idx) => idx !== rowIndex && r.teamName.trim().toLowerCase() === teamLower && teamLower.length > 0,
    );
    const teamNameInvalid =
      !isValidName(row.teamName) ||
      existingNames.has(teamLower) ||
      duplicateInGrid;

    const captainNameInvalid = !isValidName(row.captainName);
    // Exact 10 digits, no letters/spaces, never auto-trimmed
    const captainPhoneInvalid = !/^\d{10}$/.test(row.captainPhone.trim());
    const captainEmailInvalid =
      row.captainEmail.trim().length > 0 && !isValidEmail(row.captainEmail);

    const memberInvalid = row.members.map((m, idx) => {
      const trimmed = m.trim();
      if (idx === 0) {
        return !isValidName(trimmed); // Member 2 is required (min 2 chars)
      }
      return trimmed.length > 0 && !isValidName(trimmed);
    });

    const hasError =
      teamNameInvalid ||
      captainNameInvalid ||
      captainPhoneInvalid ||
      captainEmailInvalid ||
      memberInvalid.some(Boolean);

    return {
      teamNameInvalid,
      captainNameInvalid,
      captainPhoneInvalid,
      captainEmailInvalid,
      memberInvalid,
      hasError,
    };
  }

  const excelHasErrors =
    excelRows.length === 0 ||
    excelRows.length > 10 ||
    excelRows.some((row, idx) => getRowValidation(row, idx, excelRows).hasError);

  async function handleSubmitExcelTeams(rowsOverride?: ExcelGridRow[]) {
    const targetRows = rowsOverride ?? excelRows;
    if (
      targetRows.length === 0 ||
      targetRows.length > 10 ||
      savingExcelTeams
    ) {
      return;
    }
    if (!rowsOverride && excelHasErrors) return;
    setBulkError("");
    setSavingExcelTeams(true);
    try {
      const createdTeams: TeamEntry[] = [];
      for (const row of targetRows) {
        const cleanMembers = row.members.map((m) => m.trim()).filter(Boolean);
        const res = await apiFetch<{ success: boolean; team: TeamEntry }>(
          "/organiser/teams",
          {
            method: "POST",
            body: JSON.stringify({
              name: row.teamName.trim(),
              captainName: row.captainName.trim(),
              captainPhone: row.captainPhone.trim(),
              captainEmail: row.captainEmail.trim(),
              memberNames: cleanMembers,
            }),
          },
        );
        createdTeams.push(res.team);
      }
      setTeams((prev) => [...createdTeams, ...prev]);
      setPasteRowsText("");
      setExcelRows([]);
      setCheckedSummary(null);
      setExcelModalOpen(false);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : "Failed to save teams",
      );
    } finally {
      setSavingExcelTeams(false);
    }
  }

  async function handleCreateTeam(e: FormEvent) {
    e.preventDefault();
    setAddTeamError("");

    if (!isValidName(teamName)) {
      setAddTeamError("Team name must be at least 2 characters");
      return;
    }
    if (!isValidName(captainName)) {
      setAddTeamError("Captain name must be at least 2 characters");
      return;
    }
    if (!isValidPhone(captainPhone)) {
      setAddTeamError("Captain phone number must be 10 digits");
      return;
    }
    if (captainEmail.trim().length > 0 && !isValidEmail(captainEmail)) {
      setAddTeamError("Please enter a valid captain email address");
      return;
    }

    const trimmedMembers = memberNames.map((m) => m.trim());
    if (trimmedMembers.length < 1 || !isValidName(trimmedMembers[0] ?? "")) {
      setAddTeamError("Member 2 name is required (at least 2 characters)");
      return;
    }
    for (let i = 0; i < trimmedMembers.length; i++) {
      if (!isValidName(trimmedMembers[i] ?? "")) {
        setAddTeamError(
          `Member ${i + 2} name must be at least 2 characters`,
        );
        return;
      }
    }
    if (trimmedMembers.length > 9) {
      setAddTeamError("A team can have at most 10 members (Captain + 9)");
      return;
    }

    setCreatingTeam(true);
    try {
      const res = await apiFetch<{ success: boolean; team: TeamEntry }>(
        "/organiser/teams",
        {
          method: "POST",
          body: JSON.stringify({
            name: teamName.trim(),
            captainName: captainName.trim(),
            captainPhone: captainPhone.trim(),
            captainEmail: captainEmail.trim(),
            memberNames: trimmedMembers,
          }),
        },
      );
      setTeams((prev) => [res.team, ...prev]);
      setAddModalOpen(false);
      resetAddModal();
    } catch (err) {
      setAddTeamError(
        err instanceof Error ? err.message : "Failed to create team",
      );
    } finally {
      setCreatingTeam(false);
    }
  }

  function handleOpenEditTeam(team: TeamEntry) {
    setEditTeamError("");
    setEditingTeamId(team.id);
    setEditTeamName(team.name);
    setEditCaptainName(team.captainName);
    setEditCaptainPhone(
      team.captainPhone === "—" ? "" : sanitizePhoneInput(team.captainPhone),
    );
    setEditCaptainEmail(team.captainEmail ?? "");
    const existingOthers =
      team.memberNames && team.memberNames.length > 0
        ? team.memberNames
        : team.memberList.filter((m) => !m.isCaptain).map((m) => m.name);
    setEditMemberNames(existingOthers.length > 0 ? existingOthers : [""]);
  }

  async function handleSaveEditedTeam(e: FormEvent) {
    e.preventDefault();
    setEditTeamError("");

    if (!isValidName(editTeamName)) {
      setEditTeamError("Team name must be at least 2 characters");
      return;
    }
    if (!isValidName(editCaptainName)) {
      setEditTeamError("Captain name must be at least 2 characters");
      return;
    }
    if (!isValidPhone(editCaptainPhone)) {
      setEditTeamError("Captain phone number must be 10 digits");
      return;
    }
    if (editCaptainEmail.trim().length > 0 && !isValidEmail(editCaptainEmail)) {
      setEditTeamError("Please enter a valid captain email address");
      return;
    }

    const trimmedMembers = editMemberNames.map((m) => m.trim());
    if (trimmedMembers.length < 1 || !isValidName(trimmedMembers[0] ?? "")) {
      setEditTeamError("Member 2 name is required (at least 2 characters)");
      return;
    }
    for (let i = 0; i < trimmedMembers.length; i++) {
      if (!isValidName(trimmedMembers[i] ?? "")) {
        setEditTeamError(
          `Member ${i + 2} name must be at least 2 characters`,
        );
        return;
      }
    }

    setSavingEdit(true);
    try {
      const res = await apiFetch<{ success: boolean; team: TeamEntry }>(
        `/organiser/teams/${editingTeamId}`,
        {
          method: "PUT",
          body: JSON.stringify({
            name: editTeamName.trim(),
            captainName: editCaptainName.trim(),
            captainPhone: editCaptainPhone.trim(),
            captainEmail: editCaptainEmail.trim(),
            memberNames: trimmedMembers,
          }),
        },
      );
      setTeams((prev) =>
        prev.map((t) => (t.id === editingTeamId ? res.team : t)),
      );
      setEditingTeamId(null);
    } catch (err) {
      setEditTeamError(
        err instanceof Error ? err.message : "Failed to update team",
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmRemoveTeam() {
    if (!teamToRemove) return;
    setRemovingTeam(true);
    try {
      await apiFetch(`/organiser/teams/${teamToRemove.id}`, {
        method: "DELETE",
      });
      setTeams((prev) => prev.filter((t) => t.id !== teamToRemove.id));
      setTeamToRemove(null);
    } finally {
      setRemovingTeam(false);
    }
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[#1f1930] sm:text-[28px]">
          Teams
        </h1>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left: Teams Table */}
        <div className="overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-[0_1px_4px_rgba(50,16,102,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edeaf2] bg-[#faf9fe] text-[11px] font-semibold tracking-wider text-[#726b80] uppercase">
                  <th className="px-4 py-3">Team</th>
                  <th className="px-3 py-3">Captain (login)</th>
                  <th className="px-3 py-3">Members (certificates)</th>
                  <th className="px-3 py-3">Scheduled in</th>
                  <th className="px-4 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edeaf2] text-[13px] text-[#2c253b]">
                {teams.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-[#726b80]"
                    >
                      No teams added yet. Click &ldquo;Add a team&rdquo; or
                      paste from Excel.
                    </td>
                  </tr>
                ) : (
                  teams.map((team) => (
                    <tr key={team.id} className="hover:bg-[#faf8ff]">
                      <td className="px-4 py-3.5 align-top font-semibold text-[#1f1930] whitespace-nowrap">
                        {team.name}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-[#1f1930]">
                          {team.captainName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#726b80]">
                          {team.captainPhone}
                          {team.captainEmail ? ` · ${team.captainEmail}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top text-[#5d556b]">
                        {team.members || "—"}
                      </td>
                      <td className="px-4 py-3.5 align-top text-[#5d556b] whitespace-nowrap">
                        {team.scheduledIn || "Not scheduled"}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6330c7]">
                          <button
                            type="button"
                            onClick={() => handleOpenEditTeam(team)}
                            className="underline underline-offset-2 hover:text-[#4b1fa3]"
                          >
                            Edit
                          </button>
                          {!team.scheduledIn && (
                            <>
                              <span className="text-[#b9aecb]">·</span>
                              <button
                                type="button"
                                onClick={() => setTeamToRemove(team)}
                                className="underline underline-offset-2 hover:text-rose-600"
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Paste from Excel + Add a team button */}
        <aside className="space-y-3">
          <div className="rounded-xl border-[1.5px] border-[#6330c7] bg-white p-5 shadow-[0_2px_8px_rgba(50,16,102,0.05)]">
            <h2 className="mb-1.5 text-base font-bold text-[#1f1930]">
              Many teams? Paste from Excel
            </h2>
            <p className="text-xs leading-relaxed text-[#5d556b]">
              Copy rows from Excel or Google Sheets, columns in this order:
            </p>
            <p className="mt-1 mb-3 text-xs leading-relaxed font-bold text-[#1f1930]">
              Team name · Captain name · Captain phone · Captain email ·
              Members
            </p>

            {bulkError && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {bulkError}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#585263]">
                  Paste rows here
                </span>
                {excelRows.length > 0 && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExcelModalOpen(true)}
                      className="cursor-pointer text-[11px] font-semibold text-[#6330c7] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExcelRows([]);
                        setPasteRowsText("");
                        setCheckedSummary(null);
                        setBulkError("");
                      }}
                      className="cursor-pointer text-[11px] font-semibold text-[#726b80] hover:text-rose-600 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {excelRows.length === 0 ? (
                <textarea
                  rows={4}
                  value={pasteRowsText}
                  onChange={(e) => setPasteRowsText(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text");
                    if (
                      pasted &&
                      (pasted.includes("\t") || pasted.includes("\n"))
                    ) {
                      e.preventDefault();
                      setPasteRowsText(pasted);
                      populateExcelRowsFromText(pasted);
                    }
                  }}
                  placeholder={
                    "Team 5\t[Name]\t98xxxxxxxx\tname@mail.com\t[Member 2]\t[Member 3]"
                  }
                  className="w-full rounded-lg border border-[#dcd6e6] bg-white p-2.5 font-mono text-xs text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                />
              ) : (
                <div className="rounded-lg border border-[#dcd6e6] bg-white">
                  <div className="max-h-56 overflow-auto">
                    <table className="w-full min-w-[900px] border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#e4dfee] bg-[#f4f1fa] font-bold text-[#4a4258]">
                          <th className="border-r border-[#e4dfee] px-2 py-1.5 text-center">
                            S.No
                          </th>
                          <th className="border-r border-[#e4dfee] px-2 py-1.5">
                            Team name
                          </th>
                          <th className="border-r border-[#e4dfee] px-2 py-1.5">
                            Captain
                          </th>
                          <th className="border-r border-[#e4dfee] px-2 py-1.5">
                            Phone
                          </th>
                          <th className="border-r border-[#e4dfee] px-2 py-1.5">
                            Email
                          </th>
                          {Array.from({ length: 9 }, (_, i) => (
                            <th
                              key={`inline-m-h-${i + 2}`}
                              className="border-r border-[#e4dfee] px-2 py-1.5"
                            >
                              M{i + 2}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#edeaf2]">
                        {(excelExpanded
                          ? excelRows
                          : excelRows.slice(0, 5)
                        ).map((row, idx) => {
                          const v = getRowValidation(row, idx, excelRows);
                          return (
                            <tr key={`inline-${row.id}`}>
                              <td className="border-r border-[#edeaf2] bg-[#faf9fe] px-2 py-1.5 text-center font-semibold text-[#5d556b]">
                                {idx + 1}
                              </td>
                              <td
                                className={`border-r border-[#edeaf2] px-2 py-1.5 whitespace-nowrap ${
                                  v.teamNameInvalid
                                    ? "bg-rose-50 font-semibold text-rose-700"
                                    : "text-[#1f1930]"
                                }`}
                              >
                                {row.teamName || "—"}
                              </td>
                              <td
                                className={`border-r border-[#edeaf2] px-2 py-1.5 whitespace-nowrap ${
                                  v.captainNameInvalid
                                    ? "bg-rose-50 font-semibold text-rose-700"
                                    : "text-[#1f1930]"
                                }`}
                              >
                                {row.captainName || "—"}
                              </td>
                              <td
                                className={`border-r border-[#edeaf2] px-2 py-1.5 font-mono whitespace-nowrap ${
                                  v.captainPhoneInvalid
                                    ? "bg-rose-50 font-semibold text-rose-700"
                                    : "text-[#1f1930]"
                                }`}
                              >
                                {row.captainPhone || "—"}
                              </td>
                              <td
                                className={`border-r border-[#edeaf2] px-2 py-1.5 whitespace-nowrap ${
                                  v.captainEmailInvalid
                                    ? "bg-rose-50 font-semibold text-rose-700"
                                    : "text-[#5d556b]"
                                }`}
                              >
                                {row.captainEmail || "—"}
                              </td>
                              {row.members.map((mVal, mIdx) => (
                                <td
                                  key={`inline-${row.id}-m-${mIdx}`}
                                  className={`border-r border-[#edeaf2] px-2 py-1.5 whitespace-nowrap ${
                                    v.memberInvalid[mIdx]
                                      ? "bg-rose-50 font-semibold text-rose-700"
                                      : "text-[#5d556b]"
                                  }`}
                                >
                                  {mVal || "—"}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {excelRows.length > 5 && (
                    <div className="border-t border-[#edeaf2] bg-[#faf9fe] px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => setExcelExpanded((prev) => !prev)}
                        className="text-[11px] font-bold text-[#6330c7] hover:underline"
                      >
                        {excelExpanded
                          ? "Collapse"
                          : `Expand (${excelRows.length - 5} more)`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCheckRows}
              className="mt-3 w-full rounded-lg bg-[#6330c7] py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#5224ad]"
            >
              Check rows
            </button>

            {checkedSummary && (
              <>
                <div className="mt-3 overflow-hidden rounded-lg border border-[#e6e1ed] text-xs">
                  {checkedSummary.ready.length > 0 && (
                    <div className="flex items-center justify-between gap-2 bg-emerald-50 px-3 py-2 text-emerald-900">
                      <span className="truncate">
                        {checkedSummary.ready
                          .map((r) => r.teamName)
                          .join(" · ")}
                      </span>
                      <span className="shrink-0 font-bold text-emerald-700">
                        Ready
                      </span>
                    </div>
                  )}
                  {checkedSummary.fix.map((item, idx) => (
                    <div
                      key={`fix-${item.rowId}-${idx}`}
                      className="flex items-center justify-between gap-2 border-t border-rose-100 bg-rose-50 px-3 py-2 text-rose-900"
                    >
                      <span className="truncate">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (item.rowIndex >= 5) setExcelExpanded(true);
                          setExcelModalOpen(true);
                        }}
                        className="shrink-0 cursor-pointer font-bold text-rose-600 hover:underline"
                      >
                        Fix
                      </button>
                    </div>
                  ))}
                  {checkedSummary.skip.map((item, idx) => (
                    <div
                      key={`skip-${item.rowId}-${idx}`}
                      className="flex items-center justify-between gap-2 border-t border-amber-100 bg-amber-50 px-3 py-2 text-amber-900"
                    >
                      <span className="truncate">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextRows = excelRows.filter(
                            (r) => r.id !== item.rowId,
                          );
                          setExcelRows(nextRows);
                          if (nextRows.length === 0) {
                            setCheckedSummary(null);
                            setPasteRowsText("");
                          } else {
                            runCheckOnRows(nextRows);
                          }
                        }}
                        className="shrink-0 cursor-pointer font-bold text-amber-700 hover:underline"
                      >
                        Skip
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={
                    checkedSummary.ready.length === 0 ||
                    checkedSummary.fix.length > 0 ||
                    savingExcelTeams
                  }
                  onClick={() =>
                    void handleSubmitExcelTeams(checkedSummary.ready)
                  }
                  className="mt-3 w-full rounded-lg bg-[#ff8238] py-2.5 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingExcelTeams
                    ? "Adding..."
                    : `Add ${checkedSummary.ready.length} ${checkedSummary.ready.length === 1 ? "team" : "teams"}`}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="w-full rounded-xl border border-[#6330c7]/40 bg-white px-4 py-2.5 text-center text-xs font-bold text-[#3a1170] shadow-xs transition hover:bg-[#faf8ff]"
          >
            + Add a team
          </button>
        </aside>
      </div>

      {/* Excel-like Tabular Preview & Validation Modal */}
      {excelModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="excel-table-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#edeaf2] px-6 py-4">
              <div>
                <h3
                  id="excel-table-title"
                  className="text-lg font-bold text-[#1f1930]"
                >
                  Review pasted teams ({excelRows.length} / 10 max)
                </h3>
                <p className="mt-0.5 text-xs text-[#726b80]">
                  Red cells have validation errors (e.g. phone must be exact 10
                  digits, min 2 characters for names, valid email). Fix them
                  directly below to enable submit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExcelModalOpen(false)}
                aria-label="Close modal"
                className="rounded px-2 py-1 text-sm text-[#726b80] hover:bg-slate-100 hover:text-[#1f1930]"
              >
                ✕
              </button>
            </div>

            {bulkError && (
              <div className="mx-6 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {bulkError}
              </div>
            )}

            <div className="flex-1 overflow-auto p-6">
              <div className="overflow-x-auto rounded-lg border border-[#d7d1e2]">
                <table className="w-full min-w-[1400px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#d7d1e2] bg-[#f4f1fa] text-[11px] font-bold text-[#4a4258]">
                      <th className="w-12 border-r border-[#e4dfee] px-2.5 py-2.5 text-center">
                        S.No
                      </th>
                      <th className="min-w-[140px] border-r border-[#e4dfee] px-2.5 py-2.5">
                        Team name *
                      </th>
                      <th className="min-w-[130px] border-r border-[#e4dfee] px-2.5 py-2.5">
                        Captain name *
                      </th>
                      <th className="min-w-[130px] border-r border-[#e4dfee] px-2.5 py-2.5">
                        Captain phone *
                      </th>
                      <th className="min-w-[160px] border-r border-[#e4dfee] px-2.5 py-2.5">
                        Captain email
                      </th>
                      {Array.from({ length: 9 }, (_, i) => (
                        <th
                          key={`head-m-${i + 2}`}
                          className="min-w-[120px] border-r border-[#e4dfee] px-2.5 py-2.5"
                        >
                          Member {i + 2} {i === 0 ? "*" : ""}
                        </th>
                      ))}
                      <th className="w-10 px-2 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e4dfee] bg-white">
                    {(excelExpanded ? excelRows : excelRows.slice(0, 5)).map(
                      (row, idx) => {
                        const v = getRowValidation(row, idx, excelRows);
                        return (
                          <tr key={row.id} className="hover:bg-[#faf8ff]">
                            <td className="border-r border-[#e4dfee] bg-[#faf9fe] px-2.5 py-2 text-center font-semibold text-[#5d556b]">
                              {idx + 1}
                            </td>
                            <td className="border-r border-[#e4dfee] p-1">
                              <input
                                type="text"
                                value={row.teamName}
                                title={
                                  v.teamNameInvalid
                                    ? "Team name must be at least 2 characters and unique"
                                    : ""
                                }
                                onChange={(e) =>
                                  setExcelRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, teamName: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                                className={`w-full rounded border px-2 py-1.5 text-xs focus:outline-none ${
                                  v.teamNameInvalid
                                    ? "border-rose-500 bg-rose-50 font-semibold text-rose-800"
                                    : "border-transparent bg-transparent text-[#1f1930] focus:border-[#6330c7] focus:bg-white"
                                }`}
                              />
                            </td>
                            <td className="border-r border-[#e4dfee] p-1">
                              <input
                                type="text"
                                value={row.captainName}
                                title={
                                  v.captainNameInvalid
                                    ? "Captain name must be at least 2 characters"
                                    : ""
                                }
                                onChange={(e) =>
                                  setExcelRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, captainName: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                                className={`w-full rounded border px-2 py-1.5 text-xs focus:outline-none ${
                                  v.captainNameInvalid
                                    ? "border-rose-500 bg-rose-50 font-semibold text-rose-800"
                                    : "border-transparent bg-transparent text-[#1f1930] focus:border-[#6330c7] focus:bg-white"
                                }`}
                              />
                            </td>
                            <td className="border-r border-[#e4dfee] p-1">
                              <input
                                type="text"
                                value={row.captainPhone}
                                title={
                                  v.captainPhoneInvalid
                                    ? `Phone must be exact 10 digits (currently ${row.captainPhone.trim().length})`
                                    : ""
                                }
                                onChange={(e) =>
                                  setExcelRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, captainPhone: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                                className={`w-full rounded border px-2 py-1.5 font-mono text-xs focus:outline-none ${
                                  v.captainPhoneInvalid
                                    ? "border-rose-500 bg-rose-50 font-semibold text-rose-800"
                                    : "border-transparent bg-transparent text-[#1f1930] focus:border-[#6330c7] focus:bg-white"
                                }`}
                              />
                            </td>
                            <td className="border-r border-[#e4dfee] p-1">
                              <input
                                type="text"
                                value={row.captainEmail}
                                title={
                                  v.captainEmailInvalid
                                    ? "Invalid email format"
                                    : ""
                                }
                                onChange={(e) =>
                                  setExcelRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, captainEmail: e.target.value }
                                        : r,
                                    ),
                                  )
                                }
                                className={`w-full rounded border px-2 py-1.5 text-xs focus:outline-none ${
                                  v.captainEmailInvalid
                                    ? "border-rose-500 bg-rose-50 font-semibold text-rose-800"
                                    : "border-transparent bg-transparent text-[#1f1930] focus:border-[#6330c7] focus:bg-white"
                                }`}
                              />
                            </td>
                            {row.members.map((mVal, mIdx) => (
                              <td
                                key={`${row.id}-m-${mIdx}`}
                                className="border-r border-[#e4dfee] p-1"
                              >
                                <input
                                  type="text"
                                  value={mVal}
                                  title={
                                    v.memberInvalid[mIdx]
                                      ? `Member ${mIdx + 2} must be at least 2 characters`
                                      : ""
                                  }
                                  onChange={(e) =>
                                    setExcelRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx
                                          ? {
                                              ...r,
                                              members: r.members.map((mv, mi) =>
                                                mi === mIdx
                                                  ? e.target.value
                                                  : mv,
                                              ),
                                            }
                                          : r,
                                      ),
                                    )
                                  }
                                  className={`w-full rounded border px-2 py-1.5 text-xs focus:outline-none ${
                                    v.memberInvalid[mIdx]
                                      ? "border-rose-500 bg-rose-50 font-semibold text-rose-800"
                                      : "border-transparent bg-transparent text-[#1f1930] focus:border-[#6330c7] focus:bg-white"
                                  }`}
                                />
                              </td>
                            ))}
                            <td className="px-2 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExcelRows((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                title="Remove row"
                                className="text-xs text-[#888190] hover:text-rose-600"
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                </table>
              </div>

              {excelRows.length > 5 && (
                <div className="mt-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setExcelExpanded((prev) => !prev)}
                    className="rounded-lg border border-[#6330c7]/40 bg-[#faf9fe] px-4 py-1.5 text-xs font-bold text-[#3a1170] transition hover:bg-[#6330c7]/10"
                  >
                    {excelExpanded
                      ? "Collapse"
                      : `Expand (${excelRows.length - 5} more ${excelRows.length - 5 === 1 ? "team" : "teams"})`}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#edeaf2] bg-[#faf9fe] px-6 py-4">
              <span className="text-xs text-[#726b80]">
                {excelHasErrors
                  ? "Fix all highlighted red cells to enable saving."
                  : `All ${excelRows.length} teams are valid and ready to add.`}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingExcelTeams}
                  onClick={() => {
                    if (checkedSummary) runCheckOnRows(excelRows);
                    setExcelModalOpen(false);
                  }}
                  className="rounded-lg border border-[#dcd6e6] bg-white px-4 py-2 text-xs font-semibold text-[#5d556b] hover:bg-slate-50 disabled:opacity-50"
                >
                  Done
                </button>
                <button
                  type="button"
                  disabled={excelHasErrors || savingExcelTeams}
                  onClick={() => void handleSubmitExcelTeams()}
                  className="rounded-lg bg-[#ff8238] px-5 py-2 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingExcelTeams
                    ? "Adding..."
                    : `Add ${excelRows.length} ${excelRows.length === 1 ? "team" : "teams"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add a Team Centered LG Modal */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-team-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleCreateTeam}
            className="w-full max-w-3xl overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edeaf2] px-6 py-4">
              <div>
                <h3
                  id="add-team-title"
                  className="text-lg font-bold text-[#1f1930]"
                >
                  Add a team
                </h3>
                <p className="mt-0.5 text-xs text-[#726b80]">
                  Enter team details, captain login info, and 1 to 9 additional
                  members (2 to 10 total).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="rounded px-2 py-1 text-sm text-[#726b80] hover:bg-slate-100 hover:text-[#1f1930]"
              >
                ✕
              </button>
            </div>

            <div className="max-h-[70vh] space-y-4 overflow-y-auto p-6">
              {addTeamError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {addTeamError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Team name <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="e.g. Team Alpha"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain name <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={captainName}
                    onChange={(e) => setCaptainName(e.target.value)}
                    placeholder="Enter captain name"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain phone <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={captainPhone}
                    onChange={(e) =>
                      setCaptainPhone(sanitizePhoneInput(e.target.value))
                    }
                    placeholder="Phone number"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain email
                  </span>
                  <input
                    type="email"
                    value={captainEmail}
                    onChange={(e) => setCaptainEmail(e.target.value)}
                    placeholder="name@mail.com"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-[#e6e1ed] bg-[#fcfbfe] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1f1930]">
                    Team members ({1 + memberNames.length} / 10)
                  </span>
                  <span className="text-[11px] text-[#726b80]">
                    Captain + {memberNames.length}{" "}
                    {memberNames.length === 1 ? "member" : "members"} (min 2
                    total)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {memberNames.map((mName, idx) => (
                    <div key={`add-member-${idx}`} className="flex items-end gap-2">
                      <label className="block flex-1">
                        <span className="mb-1 block text-xs font-semibold text-[#585263]">
                          Member {idx + 2} name{" "}
                          {idx === 0 && (
                            <span className="text-rose-500">*</span>
                          )}
                        </span>
                        <input
                          type="text"
                          required
                          value={mName}
                          onChange={(e) =>
                            setMemberNames((prev) =>
                              prev.map((val, i) =>
                                i === idx ? e.target.value : val,
                              ),
                            )
                          }
                          placeholder={`Member ${idx + 2} name`}
                          className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] placeholder:text-[#9c95a8] focus:border-[#6330c7] focus:ring-2 focus:ring-[#6330c7]/20 focus:outline-none"
                        />
                      </label>

                      {idx === memberNames.length - 1 &&
                        memberNames.length < 9 && (
                          <button
                            type="button"
                            onClick={() =>
                              setMemberNames((prev) => [...prev, ""])
                            }
                            title="Add another member"
                            aria-label="Add another member"
                            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-[#6330c7] text-base font-bold text-white shadow-xs transition hover:bg-[#5224ad]"
                          >
                            +
                          </button>
                        )}

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setMemberNames((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          title={`Remove Member ${idx + 2}`}
                          aria-label={`Remove Member ${idx + 2}`}
                          className="flex h-[38px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#dcd6e6] bg-white text-xs text-[#726b80] hover:border-rose-300 hover:text-rose-600"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#edeaf2] bg-[#faf9fe] px-6 py-4">
              <button
                type="button"
                disabled={creatingTeam}
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg border border-[#dcd6e6] bg-white px-4 py-2 text-xs font-semibold text-[#5d556b] hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingTeam}
                className="rounded-lg bg-[#ff8238] px-5 py-2 text-xs font-bold text-[#221610] shadow-xs transition hover:bg-[#f47324] disabled:opacity-50"
              >
                {creatingTeam ? "Creating..." : "Create team"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Team Modal */}
      {editingTeamId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-team-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleSaveEditedTeam}
            className="w-full max-w-3xl overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#edeaf2] px-6 py-4">
              <h3
                id="edit-team-title"
                className="text-lg font-bold text-[#1f1930]"
              >
                Edit team
              </h3>
              <button
                type="button"
                onClick={() => setEditingTeamId(null)}
                aria-label="Close modal"
                className="rounded px-2 py-1 text-sm text-[#726b80] hover:bg-slate-100 hover:text-[#1f1930]"
              >
                ✕
              </button>
            </div>

            <div className="max-h-[70vh] space-y-4 overflow-y-auto p-6">
              {editTeamError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {editTeamError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Team name <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={editTeamName}
                    onChange={(e) => setEditTeamName(e.target.value)}
                    placeholder="e.g. Team Alpha"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain name <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={editCaptainName}
                    onChange={(e) => setEditCaptainName(e.target.value)}
                    placeholder="Enter captain name"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain phone <span className="text-rose-500">*</span>
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={editCaptainPhone}
                    onChange={(e) =>
                      setEditCaptainPhone(sanitizePhoneInput(e.target.value))
                    }
                    placeholder="Phone number"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#585263]">
                    Captain email
                  </span>
                  <input
                    type="email"
                    value={editCaptainEmail}
                    onChange={(e) => setEditCaptainEmail(e.target.value)}
                    placeholder="name@mail.com"
                    className="w-full rounded-lg border border-[#dcd6e6] px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:outline-none"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-[#e6e1ed] bg-[#fcfbfe] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1f1930]">
                    Team members ({1 + editMemberNames.length} / 10)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {editMemberNames.map((mName, idx) => (
                    <div
                      key={`edit-member-${idx}`}
                      className="flex items-end gap-2"
                    >
                      <label className="block flex-1">
                        <span className="mb-1 block text-xs font-semibold text-[#585263]">
                          Member {idx + 2} name{" "}
                          {idx === 0 && (
                            <span className="text-rose-500">*</span>
                          )}
                        </span>
                        <input
                          type="text"
                          required
                          value={mName}
                          onChange={(e) =>
                            setEditMemberNames((prev) =>
                              prev.map((val, i) =>
                                i === idx ? e.target.value : val,
                              ),
                            )
                          }
                          placeholder={`Member ${idx + 2} name`}
                          className="w-full rounded-lg border border-[#dcd6e6] bg-white px-3 py-2 text-[13px] text-[#1f1930] focus:border-[#6330c7] focus:outline-none"
                        />
                      </label>

                      {idx === editMemberNames.length - 1 &&
                        editMemberNames.length < 9 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditMemberNames((prev) => [...prev, ""])
                            }
                            title="Add another member"
                            aria-label="Add another member"
                            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-[#6330c7] text-base font-bold text-white shadow-xs transition hover:bg-[#5224ad]"
                          >
                            +
                          </button>
                        )}

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditMemberNames((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          title={`Remove Member ${idx + 2}`}
                          aria-label={`Remove Member ${idx + 2}`}
                          className="flex h-[38px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#dcd6e6] bg-white text-xs text-[#726b80] hover:border-rose-300 hover:text-rose-600"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#edeaf2] bg-[#faf9fe] px-6 py-4">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingTeamId(null)}
                className="rounded-lg border border-[#dcd6e6] bg-white px-4 py-2 text-xs font-semibold text-[#5d556b] hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-[#ff8238] px-5 py-2 text-xs font-bold text-[#221610] hover:bg-[#f47324] disabled:opacity-50"
              >
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Team Confirmation Modal */}
      {teamToRemove && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-team-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-[#e6e1ed] bg-white shadow-xl">
            <div className="border-b border-[#edeaf2] px-5 py-4">
              <h3
                id="remove-team-title"
                className="text-base font-bold text-[#1f1930]"
              >
                Remove team?
              </h3>
            </div>
            <p className="px-5 py-4 text-xs leading-relaxed text-[#5d556b]">
              Are you sure you want to remove{" "}
              <strong className="font-semibold text-[#1f1930]">
                {teamToRemove.name}
              </strong>
              ? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5 border-t border-[#edeaf2] bg-[#faf9fe] px-5 py-3.5">
              <button
                type="button"
                disabled={removingTeam}
                onClick={() => setTeamToRemove(null)}
                className="rounded-lg border border-[#dcd6e6] bg-white px-4 py-2 text-xs font-semibold text-[#5d556b] hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingTeam}
                onClick={() => void handleConfirmRemoveTeam()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {removingTeam ? "Removing..." : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
