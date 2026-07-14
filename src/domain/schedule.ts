import { daysInMonth, monthTitle, toDateId, toMonthId } from "./date";
import { DEFAULT_OFFICERS } from "./officers";
import type { DutyAssignment, DutyKind, DutyMonth, DutyWarning, Officer, OfficerDutyStats, PlannerState } from "./types";

export const DUTY_KINDS: Array<{ id: DutyKind; title: string; accent: string }> = [
  { id: "soch", title: "СОЧ/ОЧ", accent: "gray" },
  { id: "ppo", title: "ППО", accent: "blue" }
];
export const NO_DUTY_NOTE = "no-duty";

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ʼ'’`]/g, "")
    .replace(/[.,/\\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function surnameOf(label: string): string {
  const clean = normalizeText(label);
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length <= 1) return clean;
  const rankWords = new Set(["м", "р", "май", "майор", "к", "н", "кап", "п", "л", "нт", "ст", "мол", "пол", "підп"]);
  return parts.find((part) => !rankWords.has(part) && part.length > 2) ?? parts[1] ?? clean;
}

function isMajorOrSenior(rank: string): boolean {
  const clean = normalizeText(rank);
  return ["майор", "підполковник", "подполковник", "полковник", "генерал"].some((seniorRank) => clean.includes(seniorRank));
}

function rankSlotPriority(officer: Officer, slot?: 1 | 2): number {
  if (!slot) return 0;
  const majorOrSenior = isMajorOrSenior(officer.rank);
  return slot === 1 ? (majorOrSenior ? 0 : 1) : majorOrSenior ? 1 : 0;
}

function daysBetween(leftDateId: string, rightDateId: string): number {
  const [leftYear, leftMonth, leftDay] = leftDateId.split("-").map(Number);
  const [rightYear, rightMonth, rightDay] = rightDateId.split("-").map(Number);
  const leftTime = Date.UTC(leftYear, leftMonth - 1, leftDay);
  const rightTime = Date.UTC(rightYear, rightMonth - 1, rightDay);
  return Math.abs((leftTime - rightTime) / 86_400_000);
}

export function officerMatchesLabel(officer: Officer, label: string): boolean {
  const exact = normalizeText(officer.label) === normalizeText(label);
  if (exact) return true;
  const sourceSurname = surnameOf(officer.label || officer.fullName);
  const labelSurname = surnameOf(label);
  return Boolean(sourceSurname && labelSurname && sourceSurname === labelSurname);
}

export function findOfficerByLabel(officers: Officer[], label: string): Officer | null {
  const clean = label.trim();
  if (!clean) return null;
  return officers.find((officer) => officerMatchesLabel(officer, clean)) ?? null;
}

export function createEmptyMonth(monthId: string): DutyMonth {
  const assignments: DutyAssignment[] = [];
  for (const day of daysInMonth(monthId)) {
    const date = toDateId(day);
    for (const kind of DUTY_KINDS) {
      assignments.push({
        id: `${monthId}:${kind.id}:${date}:1`,
        kind: kind.id,
        date,
        slot: 1,
        officerId: null
      });
      assignments.push({
        id: `${monthId}:${kind.id}:${date}:2`,
        kind: kind.id,
        date,
        slot: 2,
        officerId: null
      });
    }
  }
  return { id: monthId, title: monthTitle(monthId), assignments };
}

export function ensureMonth(state: PlannerState, monthId: string): PlannerState {
  if (state.months.some((month) => month.id === monthId)) return state;
  return {
    ...state,
    months: [...state.months, createEmptyMonth(monthId)],
    selectedMonthId: monthId,
    updatedAt: new Date().toISOString()
  };
}

export function getSelectedMonth(state: PlannerState): DutyMonth {
  return state.months.find((month) => month.id === state.selectedMonthId) ?? state.months[0] ?? createEmptyMonth(toMonthId(new Date()));
}

export function assignmentFor(month: DutyMonth, kind: DutyKind, date: string, slot: 1 | 2): DutyAssignment {
  return (
    month.assignments.find((assignment) => assignment.kind === kind && assignment.date === date && assignment.slot === slot) ?? {
      id: `${month.id}:${kind}:${date}:${slot}`,
      kind,
      date,
      slot,
      officerId: null
    }
  );
}

export function upsertAssignment(month: DutyMonth, next: DutyAssignment): DutyMonth {
  const found = month.assignments.some((assignment) => assignment.id === next.id);
  return {
    ...month,
    assignments: found
      ? month.assignments.map((assignment) => (assignment.id === next.id ? next : assignment))
      : [...month.assignments, next]
  };
}

export function updateAssignment(state: PlannerState, assignment: DutyAssignment): PlannerState {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    months: state.months.map((month) => (month.id === state.selectedMonthId ? upsertAssignment(month, assignment) : month))
  };
}

export function findRestConflict(state: PlannerState, assignment: DutyAssignment): DutyAssignment | null {
  if (!assignment.officerId) return null;

  for (const month of state.months) {
    for (const current of month.assignments) {
      if (current.id === assignment.id || current.officerId !== assignment.officerId || isNoDutyAssignment(current)) continue;
      if (daysBetween(current.date, assignment.date) <= 1) return current;
    }
  }

  return null;
}

export function isNoDutyAssignment(assignment: DutyAssignment): boolean {
  return assignment.note === NO_DUTY_NOTE;
}

export function isNoDutyDate(month: DutyMonth, kind: DutyKind, date: string): boolean {
  return ([1, 2] as const).every((slot) => isNoDutyAssignment(assignmentFor(month, kind, date, slot)));
}

export function setNoDutyForDate(state: PlannerState, kind: DutyKind, date: string, noDuty: boolean): PlannerState {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
    months: state.months.map((month) => {
      if (month.id !== state.selectedMonthId) return month;
      return ([1, 2] as const).reduce((nextMonth, slot) => {
        const current = assignmentFor(nextMonth, kind, date, slot);
        return upsertAssignment(nextMonth, {
          ...current,
          officerId: noDuty ? null : current.officerId,
          note: noDuty ? NO_DUTY_NOTE : undefined
        });
      }, month);
    })
  };
}

export function calculateStats(state: PlannerState): OfficerDutyStats[] {
  const counts = new Map<string, { soch: number; ppo: number; lastDutyDate: string | null; lastDutyByKind: Record<DutyKind, string | null> }>();
  for (const officer of state.officers) {
    counts.set(officer.id, { soch: 0, ppo: 0, lastDutyDate: null, lastDutyByKind: { soch: null, ppo: null } });
  }
  for (const month of state.months) {
    for (const assignment of month.assignments) {
      if (!assignment.officerId) continue;
      const count = counts.get(assignment.officerId);
      if (!count) continue;
      count[assignment.kind] += 1;
      if (!count.lastDutyDate || assignment.date > count.lastDutyDate) {
        count.lastDutyDate = assignment.date;
      }
      if (!count.lastDutyByKind[assignment.kind] || assignment.date > count.lastDutyByKind[assignment.kind]!) {
        count.lastDutyByKind[assignment.kind] = assignment.date;
      }
    }
  }
  return state.officers
    .filter((officer) => officer.active)
    .map((officer) => {
      const count = counts.get(officer.id) ?? { soch: 0, ppo: 0, lastDutyDate: null, lastDutyByKind: { soch: null, ppo: null } };
      const total = count.soch + count.ppo;
      const status: OfficerDutyStats["status"] =
        count.soch > 0 && count.ppo > 0 ? "both" : count.ppo > 0 ? "ppo" : count.soch > 0 ? "soch" : "none";
      return { officer, soch: count.soch, ppo: count.ppo, total, lastDutyDate: count.lastDutyDate, lastDutyByKind: count.lastDutyByKind, status };
    });
}

export function sortOfficerStatsForDropdown(stats: OfficerDutyStats[], kind?: DutyKind, slot?: 1 | 2): OfficerDutyStats[] {
  return [...stats].sort((a, b) => {
    const aKind = kind ? a[kind] : a.total;
    const bKind = kind ? b[kind] : b.total;
    const aNeverAssigned = a.total === 0 ? 0 : 1;
    const bNeverAssigned = b.total === 0 ? 0 : 1;
    return (
      aNeverAssigned - bNeverAssigned ||
      (a.lastDutyDate ?? "").localeCompare(b.lastDutyDate ?? "") ||
      rankSlotPriority(a.officer, slot) - rankSlotPriority(b.officer, slot) ||
      aKind - bKind ||
      a.total - b.total ||
      a.officer.number - b.officer.number ||
      a.officer.label.localeCompare(b.officer.label)
    );
  });
}

export function sortedOfficersForDropdown(state: PlannerState, kind?: DutyKind, slot?: 1 | 2): OfficerDutyStats[] {
  return sortOfficerStatsForDropdown(calculateStats(state), kind, slot);
}

export type AutoAssignMonthResult = {
  state: PlannerState;
  filled: number;
  skipped: number;
};

export function autoAssignSelectedMonth(state: PlannerState): AutoAssignMonthResult {
  const month = state.months.find((item) => item.id === state.selectedMonthId);
  if (!month) return { state, filled: 0, skipped: 0 };

  let nextState = state;
  let filled = 0;
  let skipped = 0;
  const kindOrder = new Map<DutyKind, number>(DUTY_KINDS.map((kind, index) => [kind.id, index]));
  const emptyAssignments = [...month.assignments]
    .filter((assignment) => !assignment.officerId && !isNoDutyAssignment(assignment))
    .sort((left, right) => left.date.localeCompare(right.date) || (kindOrder.get(left.kind) ?? 0) - (kindOrder.get(right.kind) ?? 0) || left.slot - right.slot);

  for (const assignment of emptyAssignments) {
    const candidate = sortedOfficersForDropdown(nextState, assignment.kind, assignment.slot).find(
      (row) => !findRestConflict(nextState, { ...assignment, officerId: row.officer.id })
    );

    if (!candidate) {
      skipped += 1;
      continue;
    }

    nextState = updateAssignment(nextState, { ...assignment, officerId: candidate.officer.id });
    filled += 1;
  }

  return { state: filled > 0 ? nextState : state, filled, skipped };
}

export function validateSchedule(state: PlannerState): DutyWarning[] {
  const warnings: DutyWarning[] = [];
  const officersById = new Map(state.officers.map((officer) => [officer.id, officer]));
  for (const month of state.months) {
    const grouped = new Map<string, DutyAssignment[]>();
    for (const assignment of month.assignments) {
      const key = `${assignment.date}:${assignment.kind}`;
      grouped.set(key, [...(grouped.get(key) ?? []), assignment]);
      if (assignment.officerId) {
        const officer = officersById.get(assignment.officerId);
        if (!officer?.phone) {
          warnings.push({
            id: `no-phone:${assignment.id}`,
            level: "warning",
            kind: assignment.kind,
            date: assignment.date,
            message: `${officer?.label ?? "Офицер"} без телефона`
          });
        }
        const restConflict = findRestConflict(state, assignment);
        if (restConflict && assignment.id < restConflict.id) {
          warnings.push({
            id: `rest:${assignment.id}:${restConflict.id}`,
            level: "danger",
            kind: assignment.kind,
            date: assignment.date,
            message: `${officer?.label ?? "Офицер"} стоит без дня отдыха: ${assignment.date} и ${restConflict.date}`
          });
        }
      }
    }
    for (const [key, assignments] of grouped) {
      const seen = new Set<string>();
      for (const assignment of assignments) {
        if (!assignment.officerId) continue;
        if (seen.has(assignment.officerId)) {
          const [date, kind] = key.split(":") as [string, DutyKind];
          warnings.push({
            id: `duplicate:${assignment.id}`,
            level: "danger",
            kind,
            date,
            message: "Один офицер выбран дважды в один наряд"
          });
        }
        seen.add(assignment.officerId);
      }
    }
  }
  return warnings;
}

export function createInitialState(): PlannerState {
  const now = new Date();
  const monthId = toMonthId(now);
  return {
    version: 1,
    updatedAt: now.toISOString(),
    officers: DEFAULT_OFFICERS,
    months: [createEmptyMonth(monthId)],
    selectedMonthId: monthId
  };
}
