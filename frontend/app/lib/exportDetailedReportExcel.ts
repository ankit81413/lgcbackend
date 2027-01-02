import ExcelJS from "exceljs";

export interface ExportLogCall {
  sectorId: string;
  direction: "up" | "down";
  effect: string;
  readingDelta: number;
  reasoningDelta: number;
}

export interface ExportLogNews {
  newsId: string;
  headline: string;
  sittingOutReason: string | null;
  readingDelta: number;
  reasoningDelta: number;
  calls: ExportLogCall[];
}

export interface ExportRoundTrade {
  sectorId: string;
  action: "buy" | "sell";
  deltaUnits: number;
  unitsAfter: number;
  unitPrice: number;
  totalInvested: number;
  movePct: number;
  profit: number;
}

export interface ExportHolding {
  units: number;
  priceAfter: number;
  value: number;
}

export interface ExportRoundHistory {
  round: number | "wildcard";
  newsIds: string[];
  readingScore: number;
  reasoningScore: number;
  maxReadingScore: number;
  maxReasoningScore: number;
  logEntries: ExportLogNews[];
  trades: ExportRoundTrade[];
  totalInvested: number;
  roundProfit: number;
  cashAfter: number | null;
  portfolioValueAfter: number | null;
  holdingsAfter: Record<string, ExportHolding>;
}

export interface ExportTeam {
  teamId: string;
  teamName: string;
  captainName: string;
  captainPhone: string;
  joined: boolean;
  completed: boolean;
  status: string;
  totalReading: number;
  maxReading: number;
  readingPercentage: number;
  totalReasoning: number;
  maxReasoning: number;
  reasoningPercentage: number;
  cash: number;
  holdingsValue: number;
  portfolioValue: number;
  totalProfit: number;
  returnPercentage: number;
  rounds: ExportRoundHistory[];
}

export interface ExportReportMeta {
  gameName: string;
  room: string;
  date: string;
  status: string;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFDCE1EB" } },
  left: { style: "thin", color: { argb: "FFDCE1EB" } },
  bottom: { style: "thin", color: { argb: "FFDCE1EB" } },
  right: { style: "thin", color: { argb: "FFDCE1EB" } },
};

const INR_FMT = '"₹"#,##0.00;-"₹"#,##0.00;"₹"0.00';
const SIGNED_INR_FMT = '+"₹"#,##0.00;-"₹"#,##0.00;"₹"0.00';

function sanitizeSheetName(name: string, used: Set<string>): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Team";
  let candidate = cleaned;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${cleaned.slice(0, 25)} ${n}`;
    n += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function applyRowBorder(row: ExcelJS.Row, colCount: number) {
  for (let c = 1; c <= colCount; c++) {
    row.getCell(c).border = THIN_BORDER;
  }
}

function populateTeamSheet(
  ws: ExcelJS.Worksheet,
  meta: ExportReportMeta,
  team: ExportTeam,
) {
  ws.views = [{ showGridLines: true }];
  ws.columns = [
    { width: 16 },
    { width: 22 },
    { width: 18 },
    { width: 24 },
    { width: 18 },
    { width: 16 },
    { width: 20 },
  ];

  // Title Banner
  ws.mergeCells("A1:G1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `THE FUND MANAGER — DETAILED TEAM REPORT (${team.teamName})`;
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4C1D95" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 30;

  // Subtitle / Meta info
  ws.mergeCells("A2:G2");
  const subCell = ws.getCell("A2");
  subCell.value = `Tournament: ${meta.gameName}   |   ${meta.room}   |   Date: ${formatDateLabel(meta.date)}   |   Captain: ${team.captainName} (${team.captainPhone})   |   Status: ${team.status}`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF3B0764" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3E8FF" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  ws.addRow([]);

  // KPI Summary Header
  const kpiHeader = ws.addRow([
    "Reading Score",
    "Reasoning Score",
    "Ending Portfolio Value",
    "Holdings Value",
    "Cash in Hand",
    "Total Profit / Loss",
    "Return %",
  ]);
  kpiHeader.height = 22;
  kpiHeader.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
  });

  const kpiValues = ws.addRow([
    `${team.totalReading} / ${team.maxReading} (${team.readingPercentage}%)`,
    `${team.totalReasoning} / ${team.maxReasoning} (${team.reasoningPercentage}%)`,
    team.portfolioValue,
    team.holdingsValue,
    team.cash,
    team.totalProfit,
    `${team.returnPercentage > 0 ? "+" : ""}${team.returnPercentage.toFixed(2)}%`,
  ]);
  kpiValues.height = 26;
  kpiValues.eachCell((cell, colNumber) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
    if (colNumber === 3 || colNumber === 4 || colNumber === 5) {
      cell.numFmt = INR_FMT;
    }
    if (colNumber === 6) {
      cell.numFmt = SIGNED_INR_FMT;
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: { argb: team.totalProfit >= 0 ? "FF047857" : "FFBE123C" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: team.totalProfit >= 0 ? "FFECFDF5" : "FFFFF1F2" },
      };
    }
    if (colNumber === 7) {
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: { argb: team.returnPercentage >= 0 ? "FF047857" : "FFBE123C" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: team.returnPercentage >= 0 ? "FFECFDF5" : "FFFFF1F2" },
      };
    }
  });

  if (!team.joined) {
    ws.addRow([]);
    const msgRow = ws.addRow(["This team did not join the match."]);
    msgRow.getCell(1).font = { name: "Calibri", size: 11, italic: true, color: { argb: "FF92400E" } };
    return;
  }

  for (const r of team.rounds) {
    ws.addRow([]);
    const roundTitle = r.round === "wildcard" ? "WILDCARD (N16)" : `ROUND ${r.round}`;
    const cashLabel =
      r.cashAfter !== null && Number.isFinite(r.cashAfter)
        ? `₹${r.cashAfter.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : "—";
    const pnlSign = r.roundProfit > 0 ? "+" : r.roundProfit < 0 ? "-" : "";
    const pnlLabel = `${pnlSign}₹${Math.abs(r.roundProfit).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Round Banner
    const bannerRow = ws.addRow([
      `${roundTitle}   |   Reading: ${r.readingScore > 0 ? `+${r.readingScore}` : r.readingScore} / ${r.maxReadingScore}   |   Reasoning: ${r.reasoningScore > 0 ? `+${r.reasoningScore}` : r.reasoningScore} / ${r.maxReasoningScore}   |   Round P&L: ${pnlLabel}   |   Cash After Round: ${cashLabel}`,
    ]);
    ws.mergeCells(bannerRow.number, 1, bannerRow.number, 7);
    bannerRow.height = 25;
    const bCell = bannerRow.getCell(1);
    bCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    bCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: r.round === "wildcard" ? "FFB45309" : "FF5B21B6" },
    };
    bCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    // --- Section A: Trader's Log ---
    const logTitle = ws.addRow(["TRADER'S LOG — Calls & Score Impact"]);
    ws.mergeCells(logTitle.number, 1, logTitle.number, 7);
    logTitle.height = 20;
    logTitle.getCell(1).font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF5B21B6" } };
    logTitle.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F3FF" } };
    logTitle.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    const logHead = ws.addRow([
      "News",
      "Sector",
      "Call",
      "Type / Reason",
      "Reading Delta",
      "Reasoning Delta",
      "Notes",
    ]);
    logHead.height = 20;
    logHead.eachCell((cell) => {
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6D28D9" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = THIN_BORDER;
    });

    if (r.logEntries.length === 0) {
      const emptyLog = ws.addRow(["No calls recorded for this round."]);
      ws.mergeCells(emptyLog.number, 1, emptyLog.number, 7);
      emptyLog.getCell(1).font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF64748B" } };
      applyRowBorder(emptyLog, 7);
    } else {
      for (const log of r.logEntries) {
        if (log.sittingOutReason) {
          const row = ws.addRow([
            log.newsId,
            "All Sectors",
            "SIT OUT",
            log.sittingOutReason,
            log.readingDelta,
            log.reasoningDelta,
            log.headline || "",
          ]);
          row.height = 20;
          applyRowBorder(row, 7);
          row.getCell(1).font = { bold: true, color: { argb: "FF5B21B6" } };
          row.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          row.getCell(3).font = { bold: true, color: { argb: "FF475569" } };
          row.getCell(3).alignment = { horizontal: "center" };
          row.getCell(5).alignment = { horizontal: "center" };
          row.getCell(6).alignment = { horizontal: "center" };
          row.getCell(5).font = {
            bold: true,
            color: { argb: log.readingDelta > 0 ? "FF047857" : log.readingDelta < 0 ? "FFBE123C" : "FF64748B" },
          };
        } else if (log.calls.length === 0) {
          const row = ws.addRow([log.newsId, "—", "NO CALL", "Skipped", log.readingDelta, log.reasoningDelta, ""]);
          row.height = 19;
          applyRowBorder(row, 7);
          row.getCell(1).font = { bold: true, color: { argb: "FF5B21B6" } };
          row.getCell(2).font = { color: { argb: "FF94A3B8" } };
          row.getCell(3).alignment = { horizontal: "center" };
          row.getCell(5).alignment = { horizontal: "center" };
          row.getCell(6).alignment = { horizontal: "center" };
        } else {
          for (const c of log.calls) {
            const isUp = c.direction === "up";
            const row = ws.addRow([
              log.newsId,
              c.sectorId,
              isUp ? "UP" : "DOWN",
              c.effect,
              c.readingDelta,
              c.reasoningDelta,
              "",
            ]);
            row.height = 20;
            applyRowBorder(row, 7);
            row.getCell(1).font = { bold: true, color: { argb: "FF5B21B6" } };
            row.getCell(2).font = { bold: true, color: { argb: "FF0F172A" } };
            row.getCell(3).alignment = { horizontal: "center" };
            row.getCell(3).fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: isUp ? "FFD1FAE5" : "FFFFE4E6" },
            };
            row.getCell(3).font = {
              bold: true,
              color: { argb: isUp ? "FF047857" : "FFBE123C" },
            };
            row.getCell(5).alignment = { horizontal: "center" };
            row.getCell(5).font = {
              bold: true,
              color: { argb: c.readingDelta > 0 ? "FF047857" : c.readingDelta < 0 ? "FFBE123C" : "FF64748B" },
            };
            row.getCell(6).alignment = { horizontal: "center" };
            row.getCell(6).font = {
              bold: true,
              color: { argb: c.reasoningDelta > 0 ? "FF0F766E" : "FF64748B" },
            };
          }
        }
      }
    }

    // --- Section B: Trader's Desk & Reveal ---
    const deskTitle = ws.addRow(["TRADER'S DESK & REVEAL — Trades & Exact Profit"]);
    ws.mergeCells(deskTitle.number, 1, deskTitle.number, 7);
    deskTitle.height = 20;
    deskTitle.getCell(1).font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F766E" } };
    deskTitle.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    deskTitle.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    const deskHead = ws.addRow([
      "Sector",
      "Action",
      "1-Unit Price (₹)",
      "Qty (Units)",
      "Total Invested (₹)",
      "Move %",
      "Exact Profit / Loss (₹)",
    ]);
    deskHead.height = 20;
    deskHead.eachCell((cell) => {
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0D9488" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = THIN_BORDER;
    });

    if (r.trades.length === 0) {
      const emptyDesk = ws.addRow(["No trades or active holdings in this round."]);
      ws.mergeCells(emptyDesk.number, 1, emptyDesk.number, 7);
      emptyDesk.getCell(1).font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF64748B" } };
      applyRowBorder(emptyDesk, 7);
    } else {
      for (const tr of r.trades) {
        const qty = tr.deltaUnits !== 0 ? Math.abs(tr.deltaUnits) : tr.unitsAfter;
        const actionLabel =
          tr.deltaUnits > 0 ? "BUY" : tr.deltaUnits < 0 ? "SELL" : "HELD";
        const row = ws.addRow([
          tr.sectorId,
          actionLabel,
          tr.unitPrice,
          qty,
          tr.totalInvested !== 0 ? tr.totalInvested : 0,
          `${tr.movePct > 0 ? "+" : ""}${tr.movePct}%`,
          tr.profit,
        ]);
        row.height = 20;
        applyRowBorder(row, 7);
        row.getCell(1).font = { bold: true, color: { argb: "FF0F172A" } };
        row.getCell(2).alignment = { horizontal: "center" };
        row.getCell(2).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb:
              actionLabel === "BUY"
                ? "FFD1FAE5"
                : actionLabel === "SELL"
                  ? "FFFEF3C7"
                  : "FFF1F5F9",
          },
        };
        row.getCell(2).font = {
          bold: true,
          color: {
            argb:
              actionLabel === "BUY"
                ? "FF047857"
                : actionLabel === "SELL"
                  ? "FFB45309"
                  : "FF475569",
          },
        };
        row.getCell(3).numFmt = INR_FMT;
        row.getCell(4).alignment = { horizontal: "center" };
        row.getCell(5).numFmt = INR_FMT;
        row.getCell(6).alignment = { horizontal: "center" };
        row.getCell(6).font = {
          bold: true,
          color: { argb: tr.movePct > 0 ? "FF047857" : tr.movePct < 0 ? "FFBE123C" : "FF64748B" },
        };
        row.getCell(7).numFmt = SIGNED_INR_FMT;
        row.getCell(7).font = {
          bold: true,
          color: { argb: tr.profit > 0 ? "FF047857" : tr.profit < 0 ? "FFBE123C" : "FF64748B" },
        };
      }

      const totalsRow = ws.addRow([
        `${roundTitle} TOTAL`,
        "",
        "",
        "",
        r.totalInvested,
        "",
        r.roundProfit,
      ]);
      totalsRow.height = 22;
      applyRowBorder(totalsRow, 7);
      totalsRow.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        cell.font = { bold: true, color: { argb: "FF0F172A" } };
      });
      totalsRow.getCell(5).numFmt = INR_FMT;
      totalsRow.getCell(7).numFmt = SIGNED_INR_FMT;
      totalsRow.getCell(7).font = {
        bold: true,
        color: { argb: r.roundProfit >= 0 ? "FF047857" : "FFBE123C" },
      };
    }

    // --- Section C: Holdings at End of Round ---
    const holdingEntries = Object.entries(r.holdingsAfter || {});
    const holdingsTitle = ws.addRow([
      `YOUR HOLDINGS AT END OF ${roundTitle} (${holdingEntries.length} Sectors)`,
    ]);
    ws.mergeCells(holdingsTitle.number, 1, holdingsTitle.number, 7);
    holdingsTitle.height = 20;
    holdingsTitle.getCell(1).font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF3730A3" } };
    holdingsTitle.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
    holdingsTitle.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };

    if (holdingEntries.length === 0) {
      const noHold = ws.addRow(["100% Cash — no sectors held at end of this round."]);
      ws.mergeCells(noHold.number, 1, noHold.number, 7);
      noHold.getCell(1).font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF64748B" } };
      applyRowBorder(noHold, 7);
    } else {
      const holdHead = ws.addRow([
        "Sector",
        "Units Held",
        `Price After ${roundTitle} (₹)`,
        "Holding Value (₹)",
        "% of Fund",
        "",
        "",
      ]);
      holdHead.height = 20;
      holdHead.eachCell((cell, col) => {
        if (col <= 5) {
          cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
          cell.alignment = { vertical: "middle", horizontal: "center" };
        }
        cell.border = THIN_BORDER;
      });
      const totalHoldVal = holdingEntries.reduce((s, [, h]) => s + (h.value || 0), 0);
      const fundTotal = (r.cashAfter ?? 0) + totalHoldVal;

      for (const [sectorId, h] of holdingEntries) {
        const pct = fundTotal > 0 ? `${((h.value / fundTotal) * 100).toFixed(1)}%` : "0.0%";
        const row = ws.addRow([sectorId, h.units, h.priceAfter, h.value, pct, "", ""]);
        row.height = 20;
        applyRowBorder(row, 7);
        row.getCell(1).font = { bold: true };
        row.getCell(2).alignment = { horizontal: "center" };
        row.getCell(3).numFmt = INR_FMT;
        row.getCell(4).numFmt = INR_FMT;
        row.getCell(4).font = { bold: true };
        row.getCell(5).alignment = { horizontal: "center" };
        row.getCell(5).font = { bold: true, color: { argb: "FF4338CA" } };
      }
    }
  }
}

async function triggerDownload(wb: ExcelJS.Workbook, filename: string) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportSingleTeamExcel(meta: ExportReportMeta, team: ExportTeam) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "The Fund Manager";
  wb.created = new Date();
  const used = new Set<string>();
  const ws = wb.addWorksheet(sanitizeSheetName(team.teamName, used));
  populateTeamSheet(ws, meta, team);
  const slug = team.teamName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await triggerDownload(wb, `${slug}-detailed-report.xlsx`);
}

export async function exportAllTeamsExcel(meta: ExportReportMeta, teams: ExportTeam[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "The Fund Manager";
  wb.created = new Date();
  const used = new Set<string>(["tournament summary"]);

  // Sheet 1: Tournament Summary
  const summaryWs = wb.addWorksheet("Tournament Summary");
  summaryWs.columns = [
    { width: 22 },
    { width: 18 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
    { width: 18 },
    { width: 20 },
    { width: 14 },
  ];

  summaryWs.mergeCells("A1:I1");
  const tCell = summaryWs.getCell("A1");
  tCell.value = `THE FUND MANAGER — ${meta.gameName.toUpperCase()} (ALL TEAMS REPORT)`;
  tCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  tCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4C1D95" } };
  tCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  summaryWs.getRow(1).height = 30;

  summaryWs.mergeCells("A2:I2");
  const sCell = summaryWs.getCell("A2");
  sCell.value = `${meta.room}   |   Date: ${formatDateLabel(meta.date)}   |   Teams: ${teams.length}   |   Status: ${meta.status}`;
  sCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF3B0764" } };
  sCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3E8FF" } };
  sCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  summaryWs.getRow(2).height = 22;

  summaryWs.addRow([]);

  const head = summaryWs.addRow([
    "Team Name",
    "Captain",
    "Status",
    "Reading Score",
    "Reasoning Score",
    "Portfolio Value (₹)",
    "Cash in Hand (₹)",
    "Total Profit (₹)",
    "Return %",
  ]);
  head.height = 24;
  head.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
  });

  for (const team of teams) {
    const row = summaryWs.addRow([
      team.teamName,
      team.captainName,
      team.status,
      `${team.totalReading} / ${team.maxReading} (${team.readingPercentage}%)`,
      `${team.totalReasoning} / ${team.maxReasoning} (${team.reasoningPercentage}%)`,
      team.portfolioValue,
      team.cash,
      team.totalProfit,
      `${team.returnPercentage > 0 ? "+" : ""}${team.returnPercentage.toFixed(2)}%`,
    ]);
    row.height = 22;
    applyRowBorder(row, 9);
    row.getCell(1).font = { bold: true };
    row.getCell(3).alignment = { horizontal: "center" };
    row.getCell(4).alignment = { horizontal: "center" };
    row.getCell(5).alignment = { horizontal: "center" };
    row.getCell(6).numFmt = INR_FMT;
    row.getCell(7).numFmt = INR_FMT;
    row.getCell(8).numFmt = SIGNED_INR_FMT;
    row.getCell(8).font = {
      bold: true,
      color: { argb: team.totalProfit >= 0 ? "FF047857" : "FFBE123C" },
    };
    row.getCell(9).alignment = { horizontal: "center" };
    row.getCell(9).font = {
      bold: true,
      color: { argb: team.returnPercentage >= 0 ? "FF047857" : "FFBE123C" },
    };
  }

  for (const team of teams) {
    const ws = wb.addWorksheet(sanitizeSheetName(team.teamName, used));
    populateTeamSheet(ws, meta, team);
  }

  const slug = meta.gameName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await triggerDownload(wb, `${slug}-all-teams-detailed-report.xlsx`);
}
