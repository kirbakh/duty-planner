import { createInitialState } from "@/domain/schedule";
import type { ExportPayload, PlannerState } from "@/domain/types";

const STORAGE_KEY = "by:duty-planner:v1";

export function normalizeState(input: unknown): PlannerState {
  if (!input || typeof input !== "object") return createInitialState();
  const candidate = input as Partial<PlannerState>;
  const fallback = createInitialState();
  return {
    version: 1,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date().toISOString(),
    officers: Array.isArray(candidate.officers) && candidate.officers.length > 0 ? candidate.officers : fallback.officers,
    months: Array.isArray(candidate.months) && candidate.months.length > 0 ? candidate.months : fallback.months,
    selectedMonthId: typeof candidate.selectedMonthId === "string" ? candidate.selectedMonthId : fallback.selectedMonthId
  };
}

export function loadStoredState(): PlannerState {
  if (typeof localStorage === "undefined") return createInitialState();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return createInitialState();
  try {
    return normalizeState(JSON.parse(raw));
  } catch {
    return createInitialState();
  }
}

export function saveStoredState(state: PlannerState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function buildJsonExport(state: PlannerState): string {
  const payload: ExportPayload = {
    exportedAt: new Date().toISOString(),
    state
  };
  return JSON.stringify(payload, null, 2);
}

export function parseJsonImport(text: string): PlannerState {
  const parsed = JSON.parse(text) as Partial<ExportPayload> | PlannerState;
  if ("state" in parsed) {
    return normalizeState(parsed.state);
  }
  return normalizeState(parsed);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
