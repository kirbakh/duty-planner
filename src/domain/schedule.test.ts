import { describe, expect, it } from "vitest";
import {
  autoAssignSelectedMonth,
  calculateStats,
  createEmptyMonth,
  findOfficerByLabel,
  findRestConflict,
  isNoDutyAssignment,
  isNoDutyDate,
  NO_DUTY_NOTE,
  setNoDutyForDate,
  sortOfficerStatsForDropdown,
  sortedOfficersForDropdown,
  validateSchedule
} from "./schedule";
import type { DutyAssignment, Officer, PlannerState } from "./types";

const officers: Officer[] = [
  {
    id: "1",
    number: 1,
    rank: "Майор",
    fullName: "Уманець Анатолій Анатолійович",
    position: "",
    phone: "1",
    label: "м-р. Уманець А.А.",
    active: true
  },
  {
    id: "2",
    number: 2,
    rank: "Полковник",
    fullName: "Ільченко Олексій Миколайович",
    position: "",
    phone: "2",
    label: "п-к. Ільченко О.М.",
    active: true
  },
  {
    id: "3",
    number: 3,
    rank: "Капітан",
    fullName: "Тестовий Петро Іванович",
    position: "",
    phone: "3",
    label: "к-н. Тестовий П.І.",
    active: true
  }
];

function state(): PlannerState {
  const month = createEmptyMonth("2026-07");
  month.assignments[0] = { ...month.assignments[0], officerId: "2" };
  return {
    version: 1,
    updatedAt: "2026-07-14T00:00:00.000Z",
    officers,
    months: [month],
    selectedMonthId: "2026-07"
  };
}

describe("schedule", () => {
  it("matches officers by surname when rank abbreviations differ", () => {
    expect(findOfficerByLabel(officers, "пол. Ільченко О.М.")?.id).toBe("2");
  });

  it("sorts dropdown by never assigned first", () => {
    expect(sortedOfficersForDropdown(state()).map((row) => row.officer.id)).toEqual(["1", "3", "2"]);
  });

  it("sorts precomputed stats the same way as state-based dropdowns", () => {
    const plannerState = state();
    expect(sortOfficerStatsForDropdown(calculateStats(plannerState), "soch", 2).map((row) => row.officer.id)).toEqual(
      sortedOfficersForDropdown(plannerState, "soch", 2).map((row) => row.officer.id)
    );
  });

  it("uses rank slot priority only after never assigned and oldest duty date", () => {
    expect(sortedOfficersForDropdown(state(), "soch", 1).map((row) => row.officer.id)).toEqual(["1", "3", "2"]);
    expect(sortedOfficersForDropdown(state(), "soch", 2).map((row) => row.officer.id)).toEqual(["3", "1", "2"]);
  });

  it("calculates stats by duty kind", () => {
    const stats = calculateStats(state());
    expect(stats.find((row) => row.officer.id === "2")?.soch).toBe(1);
    expect(stats.find((row) => row.officer.id === "1")?.total).toBe(0);
    expect(stats.find((row) => row.officer.id === "2")?.lastDutyByKind.soch).toBe("2026-07-01");
  });

  it("sorts replacement candidates by never assigned and oldest last duty", () => {
    const month = createEmptyMonth("2026-07");
    month.assignments[0] = { ...month.assignments[0], officerId: "1" };
    month.assignments[2] = { ...month.assignments[2], officerId: "2" };
    month.assignments[6] = { ...month.assignments[6], officerId: "3" };
    month.assignments[8] = { ...month.assignments[8], officerId: "3" };
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers,
      months: [month],
      selectedMonthId: "2026-07"
    };

    expect(sortedOfficersForDropdown(plannerState, "ppo").map((row) => row.officer.id)).toEqual(["1", "2", "3"]);
    expect(sortedOfficersForDropdown(plannerState, "soch").map((row) => row.officer.id)).toEqual(["2", "1", "3"]);
  });

  it("marks a duty date as nobody stood and clears both slots", () => {
    const month = createEmptyMonth("2026-07");
    month.assignments[0] = { ...month.assignments[0], officerId: "1" };
    month.assignments[1] = { ...month.assignments[1], officerId: "2" };
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers,
      months: [month],
      selectedMonthId: "2026-07"
    };

    const noDutyState = setNoDutyForDate(plannerState, "soch", "2026-07-01", true);
    const assignments = noDutyState.months[0].assignments.filter((assignment) => assignment.kind === "soch" && assignment.date === "2026-07-01");
    expect(assignments).toHaveLength(2);
    expect(isNoDutyDate(noDutyState.months[0], "soch", "2026-07-01")).toBe(true);
    expect(assignments.every(isNoDutyAssignment)).toBe(true);
    expect(assignments.every((assignment) => assignment.officerId === null)).toBe(true);

    const activeState = setNoDutyForDate(noDutyState, "soch", "2026-07-01", false);
    expect(isNoDutyDate(activeState.months[0], "soch", "2026-07-01")).toBe(false);
    expect(activeState.months[0].assignments.filter((assignment) => assignment.kind === "soch" && assignment.date === "2026-07-01").some(isNoDutyAssignment)).toBe(false);
  });

  it("prevents assigning the same officer on adjacent duty dates", () => {
    const month = createEmptyMonth("2026-07");
    month.assignments[0] = { ...month.assignments[0], officerId: "1" };
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers,
      months: [month],
      selectedMonthId: "2026-07"
    };

    expect(findRestConflict(plannerState, { ...month.assignments[8], officerId: "1" })).toBeNull();
    expect(findRestConflict(plannerState, { ...month.assignments[4], officerId: "1" })?.date).toBe("2026-07-01");
    expect(validateSchedule({ ...plannerState, months: [{ ...month, assignments: month.assignments.map((assignment, index) => (index === 4 ? { ...assignment, officerId: "1" } : assignment)) }] }).some((warning) => warning.id.startsWith("rest:"))).toBe(true);
  });

  it("prevents assigning the same officer to different duty kinds on the same day", () => {
    const month = createEmptyMonth("2026-07");
    month.assignments[0] = { ...month.assignments[0], officerId: "1" };
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers,
      months: [month],
      selectedMonthId: "2026-07"
    };

    expect(findRestConflict(plannerState, { ...month.assignments[2], officerId: "1" })?.kind).toBe("soch");
  });

  it("auto assigns only empty selected-month slots", () => {
    const assignments: DutyAssignment[] = [
      { id: "2026-07:soch:2026-07-01:1", kind: "soch", date: "2026-07-01", slot: 1, officerId: "2" },
      { id: "2026-07:soch:2026-07-01:2", kind: "soch", date: "2026-07-01", slot: 2, officerId: null },
      { id: "2026-07:ppo:2026-07-03:1", kind: "ppo", date: "2026-07-03", slot: 1, officerId: null },
      { id: "2026-07:ppo:2026-07-03:2", kind: "ppo", date: "2026-07-03", slot: 2, officerId: null, note: NO_DUTY_NOTE }
    ];
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers,
      months: [{ id: "2026-07", title: "Липень 2026", assignments }],
      selectedMonthId: "2026-07"
    };

    const result = autoAssignSelectedMonth(plannerState);
    const nextAssignments = result.state.months[0].assignments;

    expect(result.filled).toBe(2);
    expect(result.skipped).toBe(0);
    expect(nextAssignments[0].officerId).toBe("2");
    expect(nextAssignments[1].officerId).toBeTruthy();
    expect(nextAssignments[1].officerId).not.toBe("2");
    expect(nextAssignments[2].officerId).toBeTruthy();
    expect(nextAssignments[3].officerId).toBeNull();
    expect(nextAssignments[3].note).toBe(NO_DUTY_NOTE);
    expect(validateSchedule(result.state)).toEqual([]);
  });

  it("leaves a slot empty when no officer can be assigned with rest rules", () => {
    const assignments: DutyAssignment[] = [
      { id: "2026-07:soch:2026-07-01:1", kind: "soch", date: "2026-07-01", slot: 1, officerId: "1" },
      { id: "2026-07:soch:2026-07-02:1", kind: "soch", date: "2026-07-02", slot: 1, officerId: null }
    ];
    const plannerState: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers: [officers[0]],
      months: [{ id: "2026-07", title: "Липень 2026", assignments }],
      selectedMonthId: "2026-07"
    };

    const result = autoAssignSelectedMonth(plannerState);

    expect(result.filled).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.state.months[0].assignments[1].officerId).toBeNull();
  });
});
