import { displayDay, displayWeekday, dutyPeriod } from "@/domain/date";
import { assignmentFor, calculateStats, DUTY_KINDS, isNoDutyDate } from "@/domain/schedule";
import type { DutyKind, DutyMonth, Officer, PlannerState } from "@/domain/types";
import ExcelJS from "exceljs";

const DAY_COLORS = ["DDEBF7", "E2F0D9", "FFF2CC", "FCE4D6", "E4DFEC", "DAEEF3", "D9EAD3", "F8CBAD"];
const HEADER_FILL = "0B5A7D";
const BORDER = { style: "thin" as const, color: { argb: "FF1F2937" } };

function officerMap(officers: Officer[]): Map<string, Officer> {
  return new Map(officers.map((officer) => [officer.id, officer]));
}

function styleCell(cell: ExcelJS.Cell, fill?: string): void {
  cell.border = { top: BORDER, right: BORDER, bottom: BORDER, left: BORDER };
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  cell.font = { name: "Times New Roman", size: 12 };
  if (fill) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${fill}` } };
  }
}

function addDutyTable(args: {
  ws: ExcelJS.Worksheet;
  month: DutyMonth;
  officers: Map<string, Officer>;
  kind: DutyKind;
  startCol: number;
  startRow: number;
}): void {
  const { ws, month, officers, kind, startCol, startRow } = args;
  const title = DUTY_KINDS.find((item) => item.id === kind)?.title ?? kind.toUpperCase();
  ws.mergeCells(startRow, startCol, startRow, startCol + 5);
  const titleCell = ws.getCell(startRow, startCol);
  titleCell.value = title;
  titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 13 };
  titleCell.alignment = { horizontal: "center" };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${HEADER_FILL}` } };

  const headers = ["Дата", "День", "Час", "№", "Черговий", "Тел."];
  headers.forEach((header, idx) => {
    const cell = ws.getCell(startRow + 1, startCol + idx);
    cell.value = header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${HEADER_FILL}` } };
    styleCell(cell);
  });

  const dates = [...new Set(month.assignments.map((assignment) => assignment.date))].filter((date) => !isNoDutyDate(month, kind, date)).sort();
  dates.forEach((date, index) => {
    const row1 = startRow + 2 + index * 2;
    const row2 = row1 + 1;
    const fill = DAY_COLORS[index % DAY_COLORS.length];
    ws.mergeCells(row1, startCol, row2, startCol);
    ws.mergeCells(row1, startCol + 1, row2, startCol + 1);
    ws.mergeCells(row1, startCol + 2, row2, startCol + 2);
    ws.getCell(row1, startCol).value = displayDay(date);
    ws.getCell(row1, startCol + 1).value = displayWeekday(date);
    ws.getCell(row1, startCol + 2).value = dutyPeriod(date);
    ([1, 2] as const).forEach((slot, slotIndex) => {
      const row = slotIndex === 0 ? row1 : row2;
      const assignment = assignmentFor(month, kind, date, slot);
      const officer = assignment.officerId ? officers.get(assignment.officerId) : null;
      ws.getCell(row, startCol + 3).value = slot;
      ws.getCell(row, startCol + 4).value = officer?.label ?? "";
      ws.getCell(row, startCol + 5).value = officer?.phone ?? "";
      for (let col = startCol; col <= startCol + 5; col += 1) {
        styleCell(ws.getCell(row, col), fill);
      }
    });
  });
}

function addOfficersSheet(wb: ExcelJS.Workbook, state: PlannerState): void {
  const ws = wb.addWorksheet("Офіцери");
  ws.columns = [
    { header: "№", width: 5 },
    { header: "Звання", width: 16 },
    { header: "ПІБ", width: 32 },
    { header: "Посада", width: 36 },
    { header: "Тел.", width: 14 },
    { header: "Список", width: 24 },
    { header: "Позивний", width: 16 },
    { header: "Активний", width: 10 }
  ];
  state.officers.forEach((officer) => {
    ws.addRow([officer.number, officer.rank, officer.fullName, officer.position, officer.phone, officer.label, officer.callsign ?? "", officer.active ? "Так" : "Ні"]);
  });
  ws.eachRow((row, rowNumber) => {
    row.eachCell((cell) => styleCell(cell, rowNumber === 1 ? HEADER_FILL : undefined));
    if (rowNumber === 1) {
      row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    }
  });
}

function addBalanceSheet(wb: ExcelJS.Workbook, state: PlannerState): void {
  const ws = wb.addWorksheet("Баланс");
  ws.columns = [
    { header: "№", width: 5 },
    { header: "Офіцер", width: 24 },
    { header: "Тел.", width: 14 },
    { header: "СОЧ", width: 8 },
    { header: "ППО", width: 8 },
    { header: "Всього", width: 8 },
    { header: "Статус", width: 16 }
  ];
  for (const row of calculateStats(state)) {
    ws.addRow([row.officer.number, row.officer.label, row.officer.phone, row.soch, row.ppo, row.total, row.status]);
  }
  ws.eachRow((row, rowNumber) => {
    row.eachCell((cell) => styleCell(cell, rowNumber === 1 ? HEADER_FILL : undefined));
    if (rowNumber === 1) {
      row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    }
  });
}

export async function exportOfficersExcel(state: PlannerState): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Duty Planner";
  addOfficersSheet(wb, state);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}

export async function exportPlannerExcel(state: PlannerState): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Duty Planner";
  const officers = officerMap(state.officers);
  for (const month of state.months) {
    const ws = wb.addWorksheet(month.title);
    ws.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];
    ws.getCell("A1").value = `Чергування — ${month.title}`;
    ws.getCell("A1").font = { bold: true, size: 18, color: { argb: `FF${HEADER_FILL}` } };
    ws.mergeCells("A1:N1");
    addDutyTable({ ws, month, officers, kind: "soch", startCol: 1, startRow: 3 });
    addDutyTable({ ws, month, officers, kind: "ppo", startCol: 9, startRow: 3 });
    [8].forEach((col) => (ws.getColumn(col).width = 3));
    [1, 9].forEach((col) => (ws.getColumn(col).width = 8));
    [2, 10].forEach((col) => (ws.getColumn(col).width = 6));
    [3, 11].forEach((col) => (ws.getColumn(col).width = 16));
    [4, 12].forEach((col) => (ws.getColumn(col).width = 5));
    [5, 13].forEach((col) => (ws.getColumn(col).width = 26));
    [6, 14].forEach((col) => (ws.getColumn(col).width = 14));
  }
  addOfficersSheet(wb, state);
  addBalanceSheet(wb, state);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}
