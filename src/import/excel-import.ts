import { addMonths, monthTitle, pad2, toDateId, toMonthId } from "@/domain/date";
import { formatOfficerLabel, makeOfficerId } from "@/domain/officers";
import { createEmptyMonth, findOfficerByLabel } from "@/domain/schedule";
import type { DutyKind, DutyMonth, Officer, PlannerState } from "@/domain/types";
import * as XLSX from "xlsx";

type Matrix = string[][];

const MONTHS: Record<string, number> = {
  січень: 1,
  лютий: 2,
  березень: 3,
  квітень: 4,
  травень: 5,
  червень: 6,
  липень: 7,
  серпень: 8,
  вересень: 9,
  жовтень: 10,
  листопад: 11,
  грудень: 12
};

export type ExcelImportResult = {
  state: PlannerState;
  warnings: string[];
};

function sheetToMatrix(sheet: XLSX.WorkSheet): Matrix {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: Matrix = [];
  for (let row = range.s.r; row <= range.e.r; row += 1) {
    const out: string[] = [];
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })] as XLSX.CellObject | undefined;
      out.push(String(cell?.w ?? cell?.v ?? "").trim());
    }
    rows.push(out);
  }
  return rows;
}

function parseOfficers(workbook: XLSX.WorkBook): Officer[] {
  const sheet = workbook.Sheets["Офіцери"];
  if (!sheet) return [];
  const matrix = sheetToMatrix(sheet);
  const officers: Officer[] = [];
  const hasLabelColumn = matrix.some((line) => line.some((cell) => cell.toLowerCase() === "список"));
  for (let row = 0; row < matrix.length; row += 1) {
    const line = matrix[row] ?? [];
    if (line.some((cell) => ["№", "звання", "піб"].includes(cell.toLowerCase()))) continue;
    const fullName = line[2] ?? "";
    const rank = line[1] ?? "";
    const hasLegacyCallsignColumn = hasLabelColumn || Boolean(line[6]);
    const label = hasLegacyCallsignColumn ? line[5] || formatOfficerLabel(rank, fullName) || fullName : formatOfficerLabel(rank, fullName) || fullName;
    const callsign = hasLegacyCallsignColumn ? line[6] ?? "" : line[5] ?? "";
    if (!fullName && !label) continue;
    const number = Number(line[0]) || officers.length + 1;
    officers.push({
      id: makeOfficerId(label, number),
      number,
      rank,
      fullName,
      position: line[3] ?? "",
      phone: line[4] ?? "",
      label,
      callsign,
      active: true
    });
  }
  return officers;
}

function inferMonthId(sheetName: string, fallback: string): string {
  const lower = sheetName.toLowerCase();
  const year = Number(sheetName.match(/20\d{2}/)?.[0] ?? fallback.slice(0, 4));
  for (const [name, month] of Object.entries(MONTHS)) {
    if (lower.includes(name)) {
      return `${year}-${pad2(month)}`;
    }
  }
  return fallback;
}

function parseDisplayDate(raw: string, monthId: string): string | null {
  const cleaned = String(raw).replace(",", ".").trim();
  const match = cleaned.match(/(\d{1,2})[.](\d{1,2})/);
  if (!match) return null;
  const [, day, month] = match;
  const year = Number(monthId.slice(0, 4));
  return toDateId(new Date(year, Number(month) - 1, Number(day)));
}

function parseScheduleTable(args: {
  matrix: Matrix;
  officers: Officer[];
  month: DutyMonth;
  kind: DutyKind;
  dateCol: number;
  slotCol: number;
  officerCol: number;
}): string[] {
  const warnings: string[] = [];
  let currentDate: string | null = null;
  for (let row = 0; row < args.matrix.length; row += 1) {
    const line = args.matrix[row] ?? [];
    const parsedDate = parseDisplayDate(line[args.dateCol] ?? "", args.month.id);
    if (parsedDate) currentDate = parsedDate;
    if (!currentDate) continue;
    const slot = Number(line[args.slotCol]);
    if (slot !== 1 && slot !== 2) continue;
    const label = line[args.officerCol] ?? "";
    if (!label) continue;
    const officer = findOfficerByLabel(args.officers, label);
    if (!officer) {
      warnings.push(`Не найден офицер "${label}" (${args.month.title}, ${args.kind}, ${currentDate})`);
      continue;
    }
    const id = `${args.month.id}:${args.kind}:${currentDate}:${slot}`;
    const existing = args.month.assignments.find((assignment) => assignment.id === id);
    const next = {
      id,
      kind: args.kind,
      date: currentDate,
      slot: slot as 1 | 2,
      officerId: officer.id
    };
    if (existing) {
      Object.assign(existing, next);
    } else {
      args.month.assignments.push(next);
    }
  }
  return warnings;
}

function parseMonth(workbook: XLSX.WorkBook, sheetName: string, officers: Officer[], fallbackMonthId: string): {
  month: DutyMonth;
  warnings: string[];
} {
  const sheet = workbook.Sheets[sheetName];
  const monthId = inferMonthId(sheetName, fallbackMonthId);
  const month = createEmptyMonth(monthId);
  month.title = monthTitle(monthId);
  if (!sheet) return { month, warnings: [] };
  const matrix = sheetToMatrix(sheet);
  const warnings = [
    ...parseScheduleTable({ matrix, officers, month, kind: "soch", dateCol: 0, slotCol: 3, officerCol: 4 }),
    ...parseScheduleTable({ matrix, officers, month, kind: "ppo", dateCol: 8, slotCol: 11, officerCol: 12 }),
    ...parseScheduleTable({ matrix, officers, month, kind: "soch", dateCol: 1, slotCol: 4, officerCol: 5 }),
    ...parseScheduleTable({ matrix, officers, month, kind: "ppo", dateCol: 9, slotCol: 12, officerCol: 13 })
  ];
  return { month, warnings };
}

export async function importPlannerFromExcel(file: File): Promise<ExcelImportResult> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: "array" });
  const officers = parseOfficers(workbook);
  const nowMonth = toMonthId(new Date());
  const candidateSheets = workbook.SheetNames.filter((name) => /\d{4}|липень|серпень|січень|лютий|березень|квітень|травень|червень|вересень|жовтень|листопад|грудень/i.test(name));
  const sheetNames = candidateSheets.length > 0 ? candidateSheets : workbook.SheetNames.filter((name) => name !== "Офіцери" && name !== "Статистика");
  const warnings: string[] = [];
  const months: DutyMonth[] = [];
  for (let idx = 0; idx < Math.max(1, sheetNames.length); idx += 1) {
    const fallback = addMonths(nowMonth, idx);
    const sheetName = sheetNames[idx];
    if (!sheetName) {
      months.push(createEmptyMonth(fallback));
      continue;
    }
    const parsed = parseMonth(workbook, sheetName, officers, fallback);
    months.push(parsed.month);
    warnings.push(...parsed.warnings);
  }
  return {
    state: {
      version: 1,
      updatedAt: new Date().toISOString(),
      officers,
      months,
      selectedMonthId: months[0]?.id ?? nowMonth
    },
    warnings
  };
}
