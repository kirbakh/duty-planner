export type DutyKind = "soch" | "ppo";

export type Officer = {
  id: string;
  number: number;
  rank: string;
  fullName: string;
  position: string;
  phone: string;
  label: string;
  callsign?: string;
  active: boolean;
};

export type DutyAssignment = {
  id: string;
  kind: DutyKind;
  date: string; // YYYY-MM-DD
  slot: 1 | 2;
  officerId: string | null;
  note?: string;
};

export type DutyMonth = {
  id: string; // YYYY-MM
  title: string;
  assignments: DutyAssignment[];
};

export type PlannerState = {
  version: 1;
  updatedAt: string;
  officers: Officer[];
  months: DutyMonth[];
  selectedMonthId: string;
};

export type OfficerDutyStats = {
  officer: Officer;
  soch: number;
  ppo: number;
  total: number;
  lastDutyDate: string | null;
  lastDutyByKind: Record<DutyKind, string | null>;
  status: "none" | "soch" | "ppo" | "both";
};

export type DutyWarning = {
  id: string;
  level: "warning" | "danger";
  message: string;
  date?: string;
  kind?: DutyKind;
};

export type ExportPayload = {
  exportedAt: string;
  state: PlannerState;
};
