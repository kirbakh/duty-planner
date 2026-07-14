import { describe, expect, it } from "vitest";
import { createEmptyMonth } from "./schedule";
import { addOfficer, createOfficer, DEFAULT_OFFICERS, formatOfficerContactCopy, formatOfficerLabel, removeOfficer, updateOfficer } from "./officers";
import type { PlannerState } from "./types";

describe("officers", () => {
  it("contains officers from the provided list", () => {
    expect(DEFAULT_OFFICERS).toHaveLength(35);
    expect(DEFAULT_OFFICERS[0]).toMatchObject({
      number: 1,
      rank: "Майор",
      fullName: "Уманець Анатолій Анатолійович",
      phone: "0957852507",
      callsign: "Фенікс",
      active: true
    });
    expect(DEFAULT_OFFICERS[34]).toMatchObject({
      number: 35,
      fullName: "СКОМОРОХ Павло Юрійович",
      phone: "0505202112"
    });
  });

  it("formats compact labels from rank and full name", () => {
    expect(formatOfficerLabel("Капітан", "Тестовий Петро Іванович")).toBe("Капітан Тестовий П.І.");
    expect(formatOfficerLabel("", "Тестовий Петро Іванович")).toBe("Тестовий П.І.");
  });

  it("formats copied phone contact as rank, full name and phone", () => {
    expect(
      formatOfficerContactCopy({
        ...DEFAULT_OFFICERS[0],
        rank: " Майор ",
        fullName: " Уманець Анатолій Анатолійович ",
        phone: " 0957852507 "
      })
    ).toBe("Майор Уманець Анатолій Анатолійович 0957852507");
  });

  it("adds an officer with the next number without mutating state", () => {
    const state: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers: [DEFAULT_OFFICERS[0]],
      months: [createEmptyMonth("2026-07")],
      selectedMonthId: "2026-07"
    };

    const next = addOfficer(state, {
      rank: "Капітан",
      fullName: "Тестовий Петро Іванович",
      position: " Нова посада ",
      phone: " 0990000000 ",
      callsign: " Тест "
    });

    expect(state.officers).toHaveLength(1);
    expect(next.officers).toHaveLength(2);
    expect(next.officers[1]).toMatchObject({
      number: 2,
      label: "Капітан Тестовий П.І.",
      position: "Нова посада",
      phone: "0990000000",
      callsign: "Тест",
      active: true
    });
    expect(next.updatedAt).not.toBe(state.updatedAt);
  });

  it("keeps an explicit label and active flag", () => {
    expect(createOfficer({ rank: "", fullName: "", label: "Черговий", active: false }, 7)).toMatchObject({
      id: "7-черговий",
      label: "Черговий",
      active: false
    });
  });

  it("updates officer fields without changing id or number", () => {
    const state: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers: [DEFAULT_OFFICERS[0]],
      months: [createEmptyMonth("2026-07")],
      selectedMonthId: "2026-07"
    };

    const next = updateOfficer(state, DEFAULT_OFFICERS[0].id, {
      rank: "Капітан",
      fullName: "Тестовий Петро Іванович",
      position: "Нова посада",
      phone: "0990000000",
      callsign: "Тест"
    });

    expect(next.officers[0]).toMatchObject({
      id: DEFAULT_OFFICERS[0].id,
      number: DEFAULT_OFFICERS[0].number,
      rank: "Капітан",
      fullName: "Тестовий Петро Іванович",
      label: "Капітан Тестовий П.І.",
      position: "Нова посада",
      phone: "0990000000",
      callsign: "Тест"
    });
    expect(state.officers[0].fullName).toBe(DEFAULT_OFFICERS[0].fullName);
  });

  it("removes an officer and clears their assignments", () => {
    const month = createEmptyMonth("2026-07");
    month.assignments[0] = { ...month.assignments[0], officerId: DEFAULT_OFFICERS[0].id };
    const state: PlannerState = {
      version: 1,
      updatedAt: "2026-07-14T00:00:00.000Z",
      officers: [DEFAULT_OFFICERS[0], DEFAULT_OFFICERS[1]],
      months: [month],
      selectedMonthId: "2026-07"
    };

    const next = removeOfficer(state, DEFAULT_OFFICERS[0].id);

    expect(next.officers.map((officer) => officer.id)).toEqual([DEFAULT_OFFICERS[1].id]);
    expect(next.months[0].assignments[0].officerId).toBeNull();
    expect(state.months[0].assignments[0].officerId).toBe(DEFAULT_OFFICERS[0].id);
  });
});
