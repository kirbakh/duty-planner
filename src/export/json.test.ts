import { describe, expect, it } from "vitest";
import { createEmptyMonth } from "@/domain/schedule";
import type { Officer, PlannerState } from "@/domain/types";
import { normalizeState, parseJsonImport } from "./json";

const officer: Officer = {
  id: "1",
  number: 1,
  rank: "Капітан",
  fullName: "Тестовий Петро Іванович",
  position: "Черговий",
  phone: "0970000000",
  label: "к-н. Тестовий П.І.",
  active: true
};

function plannerState(): PlannerState {
  return {
    version: 1,
    updatedAt: "2026-07-14T00:00:00.000Z",
    officers: [officer],
    months: [createEmptyMonth("2026-07")],
    selectedMonthId: "2026-07"
  };
}

describe("json export helpers", () => {
  it("normalizes incomplete state with safe defaults", () => {
    const normalized = normalizeState({ updatedAt: "2026-07-14T00:00:00.000Z" });

    expect(normalized.version).toBe(1);
    expect(normalized.updatedAt).toBe("2026-07-14T00:00:00.000Z");
    expect(normalized.officers.length).toBeGreaterThan(0);
    expect(normalized.months.length).toBeGreaterThan(0);
  });

  it("parses both raw planner state and exported payload", () => {
    const state = plannerState();

    expect(parseJsonImport(JSON.stringify(state)).selectedMonthId).toBe("2026-07");
    expect(parseJsonImport(JSON.stringify({ exportedAt: "2026-07-14T00:00:00.000Z", state })).officers[0].id).toBe("1");
  });
});
