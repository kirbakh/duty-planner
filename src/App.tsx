import clsx from "clsx";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  GripVertical,
  EyeOff,
  Moon,
  Pencil,
  Pin,
  Plus,
  Printer,
  Redo2,
  Sun,
  Trash2,
  Undo2,
  Users,
  X
} from "lucide-react";
import { type FormEvent, type PointerEvent as ReactPointerEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppHeader } from "@/components/AppHeader";
import { addMonths, daysInMonth, displayDay, displayWeekday, dutyPeriod, toDateId, toMonthId } from "@/domain/date";
import { addOfficer, formatOfficerContactCopy, formatOfficerLabel, removeOfficer, updateOfficer, type OfficerDraft } from "@/domain/officers";
import {
  assignmentFor,
  autoAssignSelectedMonth,
  calculateStats,
  createEmptyMonth,
  createInitialState,
  DUTY_KINDS,
  findRestConflict,
  isNoDutyAssignment,
  isNoDutyDate,
  normalizeText,
  setNoDutyForDate,
  sortOfficerStatsForDropdown,
  surnameOf,
  updateAssignment,
  validateSchedule
} from "@/domain/schedule";
import type { DutyAssignment, DutyKind, DutyMonth, Officer, OfficerDutyStats, PlannerState } from "@/domain/types";
import { buildJsonExport, downloadBlob, parseJsonImport } from "@/export/json";
import { usePlannerHistory } from "@/hooks/usePlannerHistory";
import { type Theme, useThemePreference } from "@/hooks/useThemePreference";

const SAMPLE_FILE_NAME = "duty-planner.json";
const EMPTY_OFFICER_DRAFT: OfficerDraft = {
  rank: "",
  fullName: "",
  position: "",
  phone: "",
  callsign: ""
};
const OFFICER_RANK_OPTIONS = ["Молодший лейтенант", "Лейтенант", "Старший лейтенант", "Капітан", "Майор", "Підполковник", "Полковник"] as const;
type OfficerDraftField = "rank" | "fullName" | "position" | "phone" | "callsign";
type Page = "schedule" | "officers";
type FloatingPosition = {
  x: number;
  y: number;
};
type FloatingDockSide = "left" | "right" | null;
type FloatingMenuLayout = FloatingPosition & {
  dockSide: FloatingDockSide;
  collapsed: boolean;
};
type NoticeKind = "success" | "info" | "warning" | "danger";
type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  message?: string;
};
type BalanceRow = {
  officer: Officer;
  completedSoch: number;
  completedPpo: number;
  completedTotal: number;
  nextDuty: {
    date: string;
    kinds: DutyKind[];
  } | null;
};

const FLOATING_MENU_STORAGE_KEY = "duty-planner-floating-menu";
const FLOATING_MENU_WIDTH = 238;
const FLOATING_MENU_COLLAPSED_WIDTH = 54;
const FLOATING_MENU_EDGE_GAP = 8;
const FLOATING_MENU_EDGE_SNAP = 58;
const NOTICE_TTL_MS = 4200;

function clampFloatingPosition(position: FloatingPosition, width = FLOATING_MENU_WIDTH): FloatingPosition {
  if (typeof window === "undefined") return position;
  return {
    x: Math.min(Math.max(FLOATING_MENU_EDGE_GAP, position.x), Math.max(FLOATING_MENU_EDGE_GAP, window.innerWidth - width - FLOATING_MENU_EDGE_GAP)),
    y: Math.min(Math.max(FLOATING_MENU_EDGE_GAP, position.y), Math.max(FLOATING_MENU_EDGE_GAP, window.innerHeight - 260))
  };
}

function floatingMenuXForDock(side: Exclude<FloatingDockSide, null>, collapsed: boolean): number {
  if (side === "left") return FLOATING_MENU_EDGE_GAP;
  return Math.max(FLOATING_MENU_EDGE_GAP, window.innerWidth - (collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH) - FLOATING_MENU_EDGE_GAP);
}

function getInitialFloatingLayout(): FloatingMenuLayout {
  const fallback = { x: 24, y: 120, dockSide: null, collapsed: false };
  try {
    const parsed = JSON.parse(localStorage.getItem(FLOATING_MENU_STORAGE_KEY) ?? "");
    if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
      const dockSide = parsed.dockSide === "left" || parsed.dockSide === "right" ? parsed.dockSide : null;
      const collapsed = Boolean(parsed.collapsed);
      const width = collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
      const position = dockSide ? { x: floatingMenuXForDock(dockSide, collapsed), y: parsed.y } : parsed;
      return { ...clampFloatingPosition(position, width), dockSide, collapsed };
    }
  } catch {
    // Ignore broken persisted coordinates and use a visible default.
  }
  return fallback;
}

function officerById(officers: Officer[]): Map<string, Officer> {
  return new Map(officers.map((officer) => [officer.id, officer]));
}

function StatusBadge({ status }: { status: OfficerDutyStats["status"] }) {
  const label = status === "both" ? "СОЧ + ППО" : status === "ppo" ? "ППО" : status === "soch" ? "СОЧ" : "Не ставился";
  return <span className={clsx("status", `status-${status}`)}>{label}</span>;
}

function percent(filled: number, total: number): number {
  return total > 0 ? Math.round((filled / total) * 100) : 0;
}

function replacementHint(row: OfficerDutyStats, kind: DutyKind): string {
  const kindTitle = kind.toUpperCase();
  const lastKindDuty = row.lastDutyByKind[kind];
  if (row.total === 0) return "не заступал вообще";
  if (!lastKindDuty) return `не стоял ${kindTitle} · последний наряд: ${displayDay(row.lastDutyDate!)}`;
  return `последний наряд: ${displayDay(row.lastDutyDate!)} · ${kindTitle}: ${displayDay(lastKindDuty)}`;
}

function officerSearchValue(officer: Officer): string {
  return normalizeText(`${officer.label} ${officer.fullName} ${officer.callsign ?? ""}`);
}

function findOfficerBySearch(rows: OfficerDutyStats[], value: string): OfficerDutyStats | null {
  const query = normalizeText(value);
  if (!query) return null;

  const exact = rows.find((row) => normalizeText(row.officer.label) === query || normalizeText(row.officer.fullName) === query);
  if (exact) return exact;

  const surnameMatch = rows.find((row) => surnameOf(row.officer.label) === query || surnameOf(row.officer.fullName) === query);
  if (surnameMatch) return surnameMatch;

  const partialMatches = rows.filter((row) => officerSearchValue(row.officer).includes(query));
  return partialMatches.length === 1 ? partialMatches[0] : null;
}

function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = previous[0];
    previous[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const nextDiagonal = previous[rightIndex];
      previous[rightIndex] =
        left[leftIndex - 1] === right[rightIndex - 1]
          ? diagonal
          : Math.min(previous[rightIndex - 1], previous[rightIndex], diagonal) + 1;
      diagonal = nextDiagonal;
    }
  }
  return previous[right.length];
}

function similarOfficerScore(fullName: string, officer: Officer): number {
  const query = normalizeText(fullName);
  if (query.length < 4) return 0;

  const officerFullName = normalizeText(officer.fullName);
  const officerLabel = normalizeText(officer.label);
  const querySurname = surnameOf(query);
  const officerSurname = surnameOf(officer.fullName || officer.label);
  const maxFullNameLength = Math.max(query.length, officerFullName.length);

  if (query === officerFullName || query === officerLabel) return 1;
  if (officerFullName.includes(query) || officerLabel.includes(query)) return 0.9;
  if (querySurname && querySurname === officerSurname) return 0.85;
  if (querySurname.length >= 4 && officerSurname.length >= 4 && editDistance(querySurname, officerSurname) <= 1) return 0.78;
  if (maxFullNameLength >= 8 && editDistance(query, officerFullName) / maxFullNameLength <= 0.18) return 0.72;

  const queryTokens = new Set(query.split(" ").filter((token) => token.length >= 3));
  const matchedTokens = officerFullName.split(" ").filter((token) => queryTokens.has(token)).length;
  return matchedTokens >= 2 ? 0.68 : 0;
}

function findSimilarOfficer(fullName: string, officers: Officer[]): Officer | null {
  return (
    officers
      .map((officer) => ({ officer, score: similarOfficerScore(fullName, officer) }))
      .filter((item) => item.score >= 0.68)
      .sort((a, b) => b.score - a.score || a.officer.number - b.officer.number)[0]?.officer ?? null
  );
}

async function copyOfficerContact(officer: Officer): Promise<void> {
  if (!navigator.clipboard) throw new Error("Буфер обмена недоступен");
  await navigator.clipboard.writeText(formatOfficerContactCopy(officer));
}

function completedStatus(row: BalanceRow): OfficerDutyStats["status"] {
  if (row.completedSoch > 0 && row.completedPpo > 0) return "both";
  if (row.completedPpo > 0) return "ppo";
  if (row.completedSoch > 0) return "soch";
  return "none";
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Неизвестная ошибка";
}

function calculateBalanceRows(state: PlannerState, todayId: string): BalanceRow[] {
  return state.officers
    .filter((officer) => officer.active)
    .map((officer) => {
      const officerAssignments = state.months
        .flatMap((monthItem) => monthItem.assignments)
        .filter((assignment) => assignment.officerId === officer.id && !isNoDutyAssignment(assignment));
      const completed = officerAssignments.filter((assignment) => assignment.date < todayId);
      const upcoming = officerAssignments.filter((assignment) => assignment.date >= todayId).sort((a, b) => a.date.localeCompare(b.date));
      const nextDate = upcoming[0]?.date ?? null;

      return {
        officer,
        completedSoch: completed.filter((assignment) => assignment.kind === "soch").length,
        completedPpo: completed.filter((assignment) => assignment.kind === "ppo").length,
        completedTotal: completed.length,
        nextDuty: nextDate
          ? {
              date: nextDate,
              kinds: Array.from(new Set(upcoming.filter((assignment) => assignment.date === nextDate).map((assignment) => assignment.kind)))
            }
          : null
      };
    });
}

function OfficerForm({ existingOfficers, onAdd }: { existingOfficers: Officer[]; onAdd: (input: OfficerDraft) => void }) {
  const [draft, setDraft] = useState<OfficerDraft>(EMPTY_OFFICER_DRAFT);
  const preview = draft.fullName.trim() ? formatOfficerLabel(draft.rank, draft.fullName) : "Заполните ПІБ";
  const similarOfficer = useMemo(() => findSimilarOfficer(draft.fullName, existingOfficers), [draft.fullName, existingOfficers]);
  const phoneLooksIncomplete = Boolean(draft.phone && draft.phone.length !== 10);

  function updateDraft(field: OfficerDraftField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function updatePhone(value: string) {
    updateDraft("phone", value.replace(/\D/g, "").slice(0, 10));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.fullName.trim()) return;
    if (similarOfficer && !confirm(`Похожий офицер уже есть: ${similarOfficer.rank} ${similarOfficer.fullName}. Добавить нового всё равно?`)) return;
    onAdd(draft);
    setDraft(EMPTY_OFFICER_DRAFT);
  }

  return (
    <form className="officer-form" onSubmit={submit}>
      <div className="form-head">
        <div>
          <h3>Добавить офицера</h3>
          <p>ПІБ обязательно, остальные поля можно заполнить позже.</p>
        </div>
      </div>

      <div className="officer-form-body">
        <div className="form-grid">
          <label>
            <span>Звание</span>
            <select value={draft.rank} onChange={(event) => updateDraft("rank", event.target.value)}>
              <option value="">Выберите звание</option>
              {OFFICER_RANK_OPTIONS.map((rank) => (
                <option key={rank} value={rank}>
                  {rank}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            <span>ПІБ *</span>
            <input required value={draft.fullName} onChange={(event) => updateDraft("fullName", event.target.value)} placeholder="Прізвище Ім’я По батькові" />
          </label>
          <label className="wide">
            <span>Должность</span>
            <textarea className="position-field" value={draft.position} onChange={(event) => updateDraft("position", event.target.value)} placeholder="Должность" rows={3} />
          </label>
          <label>
            <span>Телефон</span>
            <input value={draft.phone} onChange={(event) => updatePhone(event.target.value)} inputMode="numeric" pattern="0[0-9]{9}" maxLength={10} placeholder="0970000000" />
            {phoneLooksIncomplete && <small className="field-hint warning">Нужно 10 цифр в формате 0970000000.</small>}
          </label>
          <label>
            <span>Позывной</span>
            <input value={draft.callsign} onChange={(event) => updateDraft("callsign", event.target.value)} placeholder="Позывной" />
          </label>
        </div>

        <div className="form-actions">
          <span>В списках будет</span>
          <strong>{preview}</strong>
          {similarOfficer && (
            <p className="similar-officer-warning">
              Похожий уже есть: <b>{similarOfficer.rank} {similarOfficer.fullName}</b>
            </p>
          )}
          {phoneLooksIncomplete && <small className="form-note-warning">Телефон выглядит неполным.</small>}
          <button type="submit" disabled={!draft.fullName.trim()}>
            <Plus size={18} />
            Добавить офицера
          </button>
        </div>
      </div>
    </form>
  );
}

function draftFromOfficer(officer: Officer): OfficerDraft {
  return {
    rank: officer.rank,
    fullName: officer.fullName,
    position: officer.position,
    phone: officer.phone,
    callsign: officer.callsign ?? ""
  };
}

function EditOfficerModal(props: {
  officer: Officer;
  onClose: () => void;
  onSave: (officerId: string, input: OfficerDraft) => void;
}) {
  const { officer, onClose, onSave } = props;
  const [draft, setDraft] = useState<OfficerDraft>(() => draftFromOfficer(officer));
  const phoneLooksIncomplete = Boolean(draft.phone && draft.phone.length !== 10);

  useEffect(() => {
    setDraft(draftFromOfficer(officer));
  }, [officer]);

  function updateDraft(field: OfficerDraftField, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function updatePhone(value: string) {
    updateDraft("phone", value.replace(/\D/g, "").slice(0, 10));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.fullName.trim()) return;
    onSave(officer.id, draft);
    onClose();
  }

  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form className="modal-card officer-edit-modal" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Редактировать офицера</h3>
            <p>№ {officer.number} · {officer.label}</p>
          </div>
          <button type="button" className="icon-button secondary" aria-label="Закрыть окно" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="form-grid edit-form-grid">
          <label>
            <span>Звание</span>
            <select value={draft.rank} onChange={(event) => updateDraft("rank", event.target.value)}>
              <option value="">Выберите звание</option>
              {OFFICER_RANK_OPTIONS.map((rank) => (
                <option key={rank} value={rank}>
                  {rank}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            <span>ПІБ *</span>
            <input required value={draft.fullName} onChange={(event) => updateDraft("fullName", event.target.value)} placeholder="Прізвище Ім’я По батькові" />
          </label>
          <label className="wide">
            <span>Посада</span>
            <textarea className="position-field" value={draft.position} onChange={(event) => updateDraft("position", event.target.value)} placeholder="Должность" rows={3} />
          </label>
          <label>
            <span>Телефон</span>
            <input value={draft.phone} onChange={(event) => updatePhone(event.target.value)} inputMode="numeric" pattern="0[0-9]{9}" maxLength={10} placeholder="0970000000" />
            {phoneLooksIncomplete && <small className="field-hint warning">Нужно 10 цифр.</small>}
          </label>
          <label>
            <span>Позывной</span>
            <input value={draft.callsign} onChange={(event) => updateDraft("callsign", event.target.value)} placeholder="Позывной" />
          </label>
        </div>

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" disabled={!draft.fullName.trim()}>
            Сохранить
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function AssignmentSelect(props: {
  state: PlannerState;
  assignment: DutyAssignment;
  sortedRows: OfficerDutyStats[];
  disabled?: boolean;
  onChange: (assignment: DutyAssignment) => void;
}) {
  const { state, assignment, sortedRows, disabled, onChange } = props;
  const datalistId = useId();
  const selectableRows = useMemo(
    () => sortedRows.filter((row) => row.officer.id === assignment.officerId || !findRestConflict(state, { ...assignment, officerId: row.officer.id })),
    [assignment, sortedRows, state]
  );
  const recommended = selectableRows[0] ?? null;
  const selectedOfficer = assignment.officerId ? state.officers.find((officer) => officer.id === assignment.officerId) : null;
  const [query, setQuery] = useState("");
  const hint = disabled
    ? "День отмечен без наряда"
    : selectedOfficer
      ? `Назначен: ${selectedOfficer.label}`
      : recommended
        ? `Рекомендовано: ${recommended.officer.label}`
        : "Нет доступных без нарушения отдыха";

  useEffect(() => {
    setQuery(disabled ? "Никто не стоял" : selectedOfficer?.label ?? "");
  }, [disabled, selectedOfficer?.label]);

  function applySearch(value: string) {
    const match = findOfficerBySearch(selectableRows, value);
    if (!match) {
      setQuery(selectedOfficer?.label ?? "");
      return;
    }

    onChange({
      ...assignment,
      officerId: match.officer.id
    });
  }

  return (
    <>
      <input
      list={datalistId}
      className="officer-select"
      value={query}
      disabled={disabled}
      placeholder={recommended ? `Поиск по фамилии · рекомендовано: ${recommended.officer.label}` : "Поиск по фамилии"}
      aria-label={`Замена или назначение ${assignment.kind.toUpperCase()}, слот ${assignment.slot}`}
      onChange={(event) => {
        const nextValue = event.target.value;
        setQuery(nextValue);
        if (!nextValue.trim()) {
          onChange({ ...assignment, officerId: null });
          return;
        }

        const exactMatch = selectableRows.find((row) => normalizeText(row.officer.label) === normalizeText(nextValue));
        if (exactMatch) {
          onChange({ ...assignment, officerId: exactMatch.officer.id });
        }
      }}
      onBlur={() => applySearch(query)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          applySearch(query);
        }
      }}
    />
      <span className={clsx("assignment-hint", !selectedOfficer && !disabled && "needs-fill")}>{hint}</span>
      <datalist id={datalistId}>
        {selectableRows.map((row, index) => (
          <option key={row.officer.id} value={row.officer.label}>
            {index === 0 ? "Рекомендовано · " : ""}
            {replacementHint(row, assignment.kind)} · всего {row.total}
          </option>
        ))}
      </datalist>
    </>
  );
}

function DutyTable(props: {
  state: PlannerState;
  stats: OfficerDutyStats[];
  month: DutyMonth;
  kind: DutyKind;
  onAssignmentChange: (assignment: DutyAssignment) => void;
  onNoDutyChange: (kind: DutyKind, date: string, noDuty: boolean) => void;
  onCopyOfficer: (officer: Officer) => void;
}) {
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const officers = useMemo(() => officerById(props.state.officers), [props.state.officers]);
  const kindMeta = DUTY_KINDS.find((item) => item.id === props.kind)!;
  const kindAssignments = props.month.assignments.filter((assignment) => assignment.kind === props.kind);
  const activeAssignments = kindAssignments.filter((assignment) => !isNoDutyAssignment(assignment));
  const filledAssignments = activeAssignments.filter((assignment) => assignment.officerId).length;
  const completion = percent(filledAssignments, activeAssignments.length);
  const todayId = toDateId(new Date());
  const shouldScrollToToday = todayId.startsWith(`${props.month.id}-`);
  const dropdownRowsBySlot = useMemo(
    () =>
      new Map<1 | 2, OfficerDutyStats[]>([
        [1, sortOfficerStatsForDropdown(props.stats, props.kind, 1)],
        [2, sortOfficerStatsForDropdown(props.stats, props.kind, 2)]
      ]),
    [props.kind, props.stats]
  );

  useLayoutEffect(() => {
    if (!shouldScrollToToday) return;

    const wrap = tableWrapRef.current;
    const todayRow = wrap?.querySelector<HTMLTableRowElement>(`tr[data-date="${todayId}"]`);
    if (!wrap || !todayRow) return;

    requestAnimationFrame(() => {
      const headerHeight = wrap.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const wrapTop = wrap.getBoundingClientRect().top;
      const rowTop = todayRow.getBoundingClientRect().top;
      wrap.scrollTop += rowTop - wrapTop - headerHeight;
    });
  }, [props.kind, props.month.id, shouldScrollToToday, todayId]);

  return (
    <section className={clsx("duty-card", `duty-${props.kind}`)}>
      <div className="table-title">
        <div>
          <span>{kindMeta.title}</span>
          <small>Дежурство 09:00 → 09:00</small>
        </div>
        <div className="table-meta">
          <strong>2 офицера в день</strong>
          <span>{filledAssignments}/{activeAssignments.length} заполнено</span>
        </div>
      </div>
      <div className="table-progress" aria-label={`${completion}% графика ${kindMeta.title} заполнено`}>
        <span style={{ width: `${completion}%` }} />
      </div>
      <div className="table-wrap" ref={tableWrapRef}>
        <table className="duty-table" aria-label={`График ${kindMeta.title}`}>
          <thead>
            <tr>
              <th>Дата</th>
              <th>День</th>
              <th>Время</th>
              <th>№</th>
              <th>Дежурный / замена</th>
              <th>Телефон</th>
            </tr>
          </thead>
          <tbody>
            {daysInMonth(props.month.id).map((day, dayIndex) => {
              const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
              const rows = ([1, 2] as const).map((slot) => assignmentFor(props.month, props.kind, date, slot));
              const noDuty = isNoDutyDate(props.month, props.kind, date);
              const isWeekend = day.getDay() === 0 || day.getDay() === 6;
              const isToday = date === todayId;
              if (noDuty) {
                return (
                  <tr key={`${props.kind}:${date}:no-duty`} data-date={date} className={clsx("day-start", `day-color-${dayIndex % 8}`, isWeekend && "is-weekend", isToday && "is-today", "is-no-duty")}>
                    <td colSpan={6} className="no-duty-row-cell">
                      <button type="button" className="no-duty-row-button" onClick={() => props.onNoDutyChange(props.kind, date, false)}>
                        <span>{displayDay(date)} · {displayWeekday(date)}</span>
                        <strong>Никто не стоял</strong>
                      </button>
                    </td>
                  </tr>
                );
              }
              return rows.map((assignment, idx) => {
                const officer = assignment.officerId ? officers.get(assignment.officerId) : null;
                return (
                  <tr
                    key={assignment.id}
                    data-date={date}
                    className={clsx("day-row", idx === 0 && "day-start", `day-color-${dayIndex % 8}`, isWeekend && "is-weekend", isToday && "is-today", noDuty && "is-no-duty", !noDuty && !assignment.officerId && "is-empty")}
                  >
                    {idx === 0 && (
                      <>
                        <td rowSpan={2} className="date-cell">
                          {displayDay(date)}
                          {isToday && <span className="today-badge">Сегодня</span>}
                          <button type="button" className={clsx("no-duty-button", noDuty && "active")} onClick={() => props.onNoDutyChange(props.kind, date, !noDuty)}>
                            Никто не стоял
                          </button>
                        </td>
                        <td rowSpan={2} className="weekday-cell">
                          {displayWeekday(date)}
                        </td>
                        <td rowSpan={2} className="period-cell">
                          {dutyPeriod(date)}
                        </td>
                      </>
                    )}
                    <td className="slot-cell">{assignment.slot}</td>
                    <td className="select-cell">
                      <AssignmentSelect state={props.state} assignment={assignment} sortedRows={dropdownRowsBySlot.get(assignment.slot) ?? []} disabled={noDuty} onChange={props.onAssignmentChange} />
                    </td>
                    <td className={clsx("phone-cell", !officer?.phone && assignment.officerId && "missing")}>
                      {officer?.phone ? (
                        <button
                          type="button"
                          className="copy-phone-button"
                          title="Скопировать звание, ПІБ и номер"
                          onClick={() => props.onCopyOfficer(officer)}
                        >
                          {officer.phone}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OfficersPanel(props: {
  stats: OfficerDutyStats[];
  onAddOfficer: (input: OfficerDraft) => void;
  onUpdateOfficer: (officerId: string, input: OfficerDraft) => void;
  onRemoveOfficer: (officer: Officer) => void;
  onExportOfficers: () => void;
  onCopyOfficer: (officer: Officer) => void;
}) {
  const { stats, onAddOfficer, onUpdateOfficer, onRemoveOfficer, onExportOfficers, onCopyOfficer } = props;
  const [search, setSearch] = useState("");
  const [editingOfficer, setEditingOfficer] = useState<Officer | null>(null);
  const sortedStats = [...stats].sort((a, b) => a.officer.number - b.officer.number);
  const missingPhone = stats.filter((row) => !row.officer.phone).length;
  const missingCallsign = stats.filter((row) => !row.officer.callsign).length;
  const neverAssigned = stats.filter((row) => row.total === 0).length;
  const normalizedSearch = normalizeText(search);
  const filteredStats = normalizedSearch
    ? sortedStats.filter((row) =>
        normalizeText(
          [
            row.officer.number,
            row.officer.rank,
            row.officer.fullName,
            row.officer.label,
            row.officer.position,
            row.officer.phone,
            row.officer.callsign ?? ""
          ].join(" ")
        ).includes(normalizedSearch)
      )
    : sortedStats;

  return (
    <section className="panel officers-panel">
      <div className="section-head">
        <h2>Офицеры</h2>
        <div className="section-actions no-print">
          <span>{stats.length} активных</span>
          <button type="button" className="secondary" onClick={onExportOfficers} disabled={stats.length === 0}>
            <FileSpreadsheet size={18} />
            Экспорт офицеров
          </button>
        </div>
      </div>
      <div className="officer-kpis">
        <div>
          <span>Активных</span>
          <strong>{stats.length}</strong>
        </div>
        <div className={clsx(missingPhone > 0 && "needs-attention")}>
          <span>Без телефона</span>
          <strong>{missingPhone}</strong>
        </div>
        <div className={clsx(missingCallsign > 0 && "needs-attention")}>
          <span>Без позывного</span>
          <strong>{missingCallsign}</strong>
        </div>
        <div>
          <span>Не ставились</span>
          <strong>{neverAssigned}</strong>
        </div>
      </div>
      <OfficerForm existingOfficers={stats.map((row) => row.officer)} onAdd={onAddOfficer} />
      {stats.length === 0 ? (
        <p className="empty-state">Добавьте офицера вручную или импортируйте Excel/JSON, чтобы увидеть распределение нагрузки.</p>
      ) : (
        <>
          <div className="officers-search">
            <label>
              <span>Поиск офицера</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Фамилия, ПІБ, звание, должность, телефон, позывной" />
            </label>
            <strong>{filteredStats.length}/{stats.length} найдено</strong>
          </div>

          {filteredStats.length === 0 ? (
            <p className="empty-state">По запросу «{search}» офицеры не найдены.</p>
          ) : (
            <div className="officers-table-wrap">
              <table className="officers-table">
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Звание</th>
                    <th>ПІБ</th>
                    <th>Посада</th>
                    <th>Тел.</th>
                    <th>Позивний</th>
                    <th>СОЧ</th>
                    <th>ППО</th>
                    <th>Всього</th>
                    <th>Действие</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStats.map((row) => (
                    <tr key={row.officer.id} className={clsx((!row.officer.phone || !row.officer.callsign) && "has-incomplete-data")}>
                      <td>{row.officer.number}</td>
                      <td>{row.officer.rank}</td>
                      <td>{row.officer.fullName}</td>
                      <td>{row.officer.position}</td>
                      <td>
                        {row.officer.phone ? (
                          <button
                            type="button"
                            className="copy-phone-button"
                            title="Скопировать звание, ПІБ и номер"
                            onClick={() => onCopyOfficer(row.officer)}
                          >
                            {row.officer.phone}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{row.officer.callsign || <span className="muted-dash">—</span>}</td>
                      <td>{row.soch}</td>
                      <td>{row.ppo}</td>
                      <td>{row.total}</td>
                      <td>
                        <div className="officer-actions">
                          <button type="button" className="edit-icon-button" title="Редактировать офицера" onClick={() => setEditingOfficer(row.officer)}>
                            <Pencil size={16} />
                            Редактировать
                          </button>
                          <button type="button" className="danger-icon-button" title="Удалить офицера" onClick={() => onRemoveOfficer(row.officer)}>
                            <Trash2 size={16} />
                            Удалить
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {editingOfficer && <EditOfficerModal officer={editingOfficer} onClose={() => setEditingOfficer(null)} onSave={onUpdateOfficer} />}
    </section>
  );
}

function BalancePanel({ rows }: { rows: BalanceRow[] }) {
  const average = rows.length ? rows.reduce((sum, row) => sum + row.completedTotal, 0) / rows.length : 0;
  const totals = rows.map((row) => row.completedTotal);
  const minTotal = totals.length ? Math.min(...totals) : 0;
  const maxTotal = totals.length ? Math.max(...totals) : 0;
  const upcomingCount = rows.filter((row) => row.nextDuty).length;
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Баланс</h2>
        <span>факт среднее: {average.toFixed(1)}</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-state">Баланс появится после добавления офицеров в график.</p>
      ) : (
        <>
          <div className="balance-overview">
            <span>Диапазон факта: {minTotal}–{maxTotal}</span>
            <span>С ближайшим нарядом: {upcomingCount}</span>
            <span>Цвет строки показывает нагрузку относительно среднего</span>
          </div>
          <div className="balance-table-wrap" tabIndex={0} aria-label="Прокручиваемая таблица баланса">
            <table className="balance-table">
              <thead>
                <tr>
                  <th>Офицер</th>
                  <th>СОЧ факт</th>
                  <th>ППО факт</th>
                  <th>Всего факт</th>
                  <th>Ближайший наряд</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.officer.id} className={clsx(row.completedTotal === 0 ? "load-zero" : row.completedTotal > average ? "load-high" : "load-low")}>
                    <td>{row.officer.label}</td>
                    <td>{row.completedSoch}</td>
                    <td>{row.completedPpo}</td>
                    <td>{row.completedTotal}</td>
                    <td>
                      {row.nextDuty ? (
                        <span className="planned-duty-badge">
                          Стоит {displayDay(row.nextDuty.date)} · {row.nextDuty.kinds.map((kind) => kind.toUpperCase()).join(" + ")}
                        </span>
                      ) : (
                        <StatusBadge status={completedStatus(row)} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function NoticeViewport({ notices, onDismiss }: { notices: Notice[]; onDismiss: (id: string) => void }) {
  if (notices.length === 0) return null;

  return createPortal(
    <div className="notice-stack no-print" aria-live="polite" aria-atomic="false">
      {notices.map((notice) => (
        <div key={notice.id} className={clsx("notice-card", `notice-${notice.kind}`)}>
          <div>
            <strong>{notice.title}</strong>
            {notice.message && <p>{notice.message}</p>}
          </div>
          <button type="button" className="notice-close" aria-label="Закрыть уведомление" onClick={() => onDismiss(notice.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}

function FloatingActionMenu(props: {
  page: Page;
  theme: Theme;
  canUndo: boolean;
  canRedo: boolean;
  canAutoAssign: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAutoAssign: () => void;
  onPageChange: (page: Page) => void;
  onPdfExport: () => void;
  onToggleTheme: () => void;
}) {
  const { page, theme, canUndo, canRedo, canAutoAssign, onUndo, onRedo, onAutoAssign, onPageChange, onPdfExport, onToggleTheme } = props;
  const [layout, setLayout] = useState<FloatingMenuLayout>(() => getInitialFloatingLayout());
  const [isSnapping, setIsSnapping] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    localStorage.setItem(FLOATING_MENU_STORAGE_KEY, JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    function keepInsideViewport() {
      setLayout((current) => {
        const width = current.collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
        const position = current.dockSide ? { x: floatingMenuXForDock(current.dockSide, current.collapsed), y: current.y } : current;
        return { ...current, ...clampFloatingPosition(position, width) };
      });
    }

    window.addEventListener("resize", keepInsideViewport);
    return () => window.removeEventListener("resize", keepInsideViewport);
  }, []);

  function snapLayout(nextLayout: FloatingMenuLayout) {
    setIsSnapping(true);
    setLayout(nextLayout);
    window.setTimeout(() => setIsSnapping(false), 360);
  }

  function dockToSide(side: Exclude<FloatingDockSide, null>, collapsed = layout.collapsed) {
    const width = collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
    snapLayout({
      ...layout,
      ...clampFloatingPosition({ x: floatingMenuXForDock(side, collapsed), y: layout.y }, width),
      dockSide: side,
      collapsed
    });
  }

  function toggleDock() {
    if (layout.dockSide) {
      const width = layout.collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
      const x = layout.dockSide === "left" ? 82 : Math.max(82, window.innerWidth - width - 82);
      snapLayout({ ...layout, ...clampFloatingPosition({ x, y: layout.y }, width), dockSide: null, collapsed: false });
      return;
    }

    const side = layout.x + FLOATING_MENU_WIDTH / 2 < window.innerWidth / 2 ? "left" : "right";
    dockToSide(side, false);
  }

  function toggleCollapsed() {
    if (layout.collapsed) {
      const side = layout.dockSide ?? (layout.x < window.innerWidth / 2 ? "left" : "right");
      dockToSide(side, false);
      return;
    }

    const side = layout.dockSide ?? (layout.x + FLOATING_MENU_WIDTH / 2 < window.innerWidth / 2 ? "left" : "right");
    dockToSide(side, true);
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: layout.x,
      originY: layout.y
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const width = layout.collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
    setLayout((current) => ({
      ...current,
      ...clampFloatingPosition(
        {
          x: drag.originX + event.clientX - drag.startX,
          y: drag.originY + event.clientY - drag.startY
        },
        width
      ),
      dockSide: null
    }));
  }

  function stopDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const width = layout.collapsed ? FLOATING_MENU_COLLAPSED_WIDTH : FLOATING_MENU_WIDTH;
    const rawPosition = {
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY
    };
    const nextPosition = clampFloatingPosition(rawPosition, width);
    const nextDockSide = rawPosition.x <= FLOATING_MENU_EDGE_SNAP ? "left" : rawPosition.x + width >= window.innerWidth - FLOATING_MENU_EDGE_SNAP ? "right" : null;
    dragRef.current = null;

    if (nextDockSide) {
      snapLayout({
        ...layout,
        x: floatingMenuXForDock(nextDockSide, layout.collapsed),
        y: nextPosition.y,
        dockSide: nextDockSide
      });
      return;
    }

    setLayout((current) => ({ ...current, ...nextPosition, dockSide: null }));
  }

  const dockTitle = layout.dockSide ? "Отклеить" : "К краю";

  return createPortal(
    <aside
      className={clsx("floating-actions no-print", layout.dockSide && `is-docked dock-${layout.dockSide}`, layout.collapsed && "is-collapsed", isSnapping && "is-snapping")}
      style={{ left: layout.x, top: layout.y }}
      aria-label="Быстрые действия"
    >
      <div className="floating-actions-head" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}>
        <GripVertical size={18} />
        {layout.collapsed ? (
          <button type="button" className="floating-tab-button" onPointerDown={(event) => event.stopPropagation()} onClick={toggleCollapsed}>
            Меню
          </button>
        ) : (
          <>
            <div className="floating-title">
              <strong>Быстрые действия</strong>
              <span>{layout.dockSide ? "приклеено к краю" : "тащи к краю для слипания"}</span>
            </div>
            <div className="floating-head-actions">
              <button type="button" className="floating-icon-action" title={dockTitle} onPointerDown={(event) => event.stopPropagation()} onClick={toggleDock}>
                <Pin size={15} />
              </button>
              <button type="button" className="floating-icon-action" title="Свернуть" onPointerDown={(event) => event.stopPropagation()} onClick={toggleCollapsed}>
                <EyeOff size={15} />
              </button>
            </div>
          </>
        )}
      </div>
      {!layout.collapsed && (
        <div className="floating-actions-grid">
          <div className="floating-status wide-mini">
            <span>{canUndo ? "Есть что откатить" : "История чистая"}</span>
            <strong>{canRedo ? "доступен шаг вперёд" : layout.dockSide ? "меню приклеено" : "свободный режим"}</strong>
          </div>
          <button type="button" className="secondary" onClick={onUndo} disabled={!canUndo}>
            <Undo2 size={16} />
            Назад
          </button>
          <button type="button" className="secondary" onClick={onRedo} disabled={!canRedo}>
            <Redo2 size={16} />
            Вперёд
          </button>
          <button type="button" onClick={onAutoAssign} disabled={!canAutoAssign}>
            Авто месяц
          </button>
          <button type="button" className="secondary" onClick={onPdfExport}>
            <Printer size={16} />
            PDF
          </button>
          <button type="button" className={clsx("ghost", page === "schedule" && "active-mini")} onClick={() => onPageChange("schedule")}>
            График
          </button>
          <button type="button" className={clsx("ghost", page === "officers" && "active-mini")} onClick={() => onPageChange("officers")}>
            Офицеры
          </button>
          <button type="button" className="ghost wide-mini" onClick={onToggleTheme}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            {theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          </button>
        </div>
      )}
    </aside>,
    document.body
  );
}

export function App() {
  const { state, canUndo, canRedo, commitPlannerState, undoPlannerState, redoPlannerState } = usePlannerHistory();
  const [theme, setTheme] = useThemePreference();
  const [page, setPage] = useState<Page>("schedule");
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const month = state.months.find((item) => item.id === state.selectedMonthId) ?? state.months[0] ?? createEmptyMonth(toMonthId(new Date()));
  const stats = useMemo(() => calculateStats(state), [state]);
  const todayId = toDateId(new Date());
  const balanceRows = useMemo(() => calculateBalanceRows(state, todayId), [state, todayId]);
  const warnings = useMemo(() => validateSchedule(state), [state]);
  const activeAssignments = month.assignments.filter((assignment) => !isNoDutyAssignment(assignment));
  const filledAssignments = activeAssignments.filter((assignment) => assignment.officerId).length;
  const emptyAssignments = Math.max(0, activeAssignments.length - filledAssignments);
  const completionPercent = percent(filledAssignments, activeAssignments.length);
  const warningCount = warnings.length + importWarnings.length;
  const emptyDates = Array.from(new Set(activeAssignments.filter((assignment) => !assignment.officerId).map((assignment) => assignment.date))).sort();
  const noDutyDates = new Set(month.assignments.filter((assignment) => isNoDutyAssignment(assignment)).map((assignment) => `${assignment.kind}:${assignment.date}`));
  const monthStatus =
    completionPercent === 100 && warningCount === 0
      ? "Готов к выгрузке"
      : warningCount > 0
        ? "Нужна проверка"
        : emptyAssignments > 0
          ? "Можно дозаполнить"
          : "Заполнено";
  const autoAssignHint = emptyAssignments > 0 ? "Заполнит только пустые ячейки и сохранит уже назначенных." : "Пустых ячеек нет.";

  function dismissNotice(id: string) {
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }

  function pushNotice(kind: NoticeKind, title: string, message?: string) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setNotices((current) => [...current.slice(-3), { id, kind, title, message }]);
    window.setTimeout(() => dismissNotice(id), NOTICE_TTL_MS);
  }

  useEffect(() => {
    function handleHistoryShortcut(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (!event.metaKey && !event.ctrlKey) return;

      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redoPlannerState();
        } else {
          undoPlannerState();
        }
      }
      if (key === "y") {
        event.preventDefault();
        redoPlannerState();
      }
    }

    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  });

  function setMonth(monthId: string) {
    commitPlannerState((current) => {
      const hasMonth = current.months.some((item) => item.id === monthId);
      return {
        ...current,
        selectedMonthId: monthId,
        months: hasMonth ? current.months : [...current.months, createEmptyMonth(monthId)],
        updatedAt: new Date().toISOString()
      };
    });
  }

  function updateSelectedAssignment(assignment: DutyAssignment) {
    const restConflict = findRestConflict(state, assignment);
    if (restConflict) {
      const officer = state.officers.find((item) => item.id === assignment.officerId);
      pushNotice("danger", "Нарушение отдыха", `${officer?.label ?? "Офицер"} уже стоит ${restConflict.date}. Один офицер не ставится в тот же или соседний день.`);
      return;
    }
    commitPlannerState((current) => updateAssignment(current, assignment));
  }

  function updateNoDuty(kind: DutyKind, date: string, noDuty: boolean) {
    commitPlannerState((current) => setNoDutyForDate(current, kind, date, noDuty));
  }

  async function handleCopyOfficer(officer: Officer) {
    try {
      await copyOfficerContact(officer);
      pushNotice("success", "Контакт скопирован", `${officer.label} · ${officer.phone}`);
    } catch (error) {
      pushNotice("warning", "Не удалось скопировать", errorMessage(error));
    }
  }

  function handleAutoAssignMonth() {
    const result = autoAssignSelectedMonth(state);
    if (result.filled === 0 && result.skipped === 0) {
      pushNotice("info", "Авторасстановка не нужна", "В выбранном месяце нет пустых слотов.");
      return;
    }

    if (result.filled > 0) {
      commitPlannerState(result.state);
    }

    if (result.skipped > 0) {
      pushNotice("warning", "Авторасстановка частично выполнена", `Заполнено: ${result.filled}. Без нарушения отдыха не удалось заполнить: ${result.skipped}.`);
      return;
    }

    pushNotice("success", "Авторасстановка завершена", `Заполнено пустых слотов: ${result.filled}.`);
  }

  function handleAddOfficer(input: OfficerDraft) {
    commitPlannerState((current) => addOfficer(current, input));
  }

  function handleUpdateOfficer(officerId: string, input: OfficerDraft) {
    commitPlannerState((current) => updateOfficer(current, officerId, input));
  }

  function handleRemoveOfficer(officer: Officer) {
    const assignedCount = state.months.reduce(
      (count, monthItem) => count + monthItem.assignments.filter((assignment) => assignment.officerId === officer.id).length,
      0
    );
    const assignedText = assignedCount > 0 ? ` Также будет очищено назначений: ${assignedCount}.` : "";
    if (!confirm(`Удалить офицера ${officer.rank} ${officer.fullName} из списка?${assignedText}`)) return;
    commitPlannerState((current) => removeOfficer(current, officer.id));
  }

  async function handleExcelImport(file: File) {
    try {
      const { importPlannerFromExcel } = await import("@/import/excel-import");
      const result = await importPlannerFromExcel(file);
      commitPlannerState(result.state);
      setImportWarnings(result.warnings);
      pushNotice(result.warnings.length > 0 ? "warning" : "success", "Excel импортирован", result.warnings.length > 0 ? `Есть предупреждения: ${result.warnings.length}.` : "Данные графика обновлены.");
    } catch (error) {
      pushNotice("danger", "Excel не импортирован", errorMessage(error));
    }
  }

  async function handleJsonImport(file: File) {
    try {
      commitPlannerState(parseJsonImport(await file.text()));
      setImportWarnings([]);
      pushNotice("success", "JSON импортирован", "Данные графика обновлены.");
    } catch (error) {
      pushNotice("danger", "JSON не импортирован", errorMessage(error));
    }
  }

  async function handleExcelExport() {
    try {
      const { exportPlannerExcel } = await import("@/export/excel-export");
      const blob = await exportPlannerExcel(state);
      downloadBlob(`grafik-naryadiv-${state.selectedMonthId}.xlsx`, blob);
      pushNotice("success", "Excel подготовлен", "Файл графика скачивается.");
    } catch (error) {
      pushNotice("danger", "Excel не создан", errorMessage(error));
    }
  }

  async function handleOfficersExport() {
    try {
      const { exportOfficersExcel } = await import("@/export/excel-export");
      const blob = await exportOfficersExcel(state);
      downloadBlob("ofitsery.xlsx", blob);
      pushNotice("success", "Офицеры экспортированы", "Файл со справочником скачивается.");
    } catch (error) {
      pushNotice("danger", "Экспорт офицеров не создан", errorMessage(error));
    }
  }

  function handleJsonExport() {
    try {
      downloadBlob(SAMPLE_FILE_NAME, new Blob([buildJsonExport(state)], { type: "application/json;charset=utf-8" }));
      pushNotice("success", "JSON подготовлен", "Файл резервной копии скачивается.");
    } catch (error) {
      pushNotice("danger", "JSON не создан", errorMessage(error));
    }
  }

  function handlePdfExport() {
    try {
      const previousTitle = document.title;
      document.title = `grafik-naryadiv-${state.selectedMonthId}`;

      const restoreTitle = () => {
        document.title = previousTitle;
        window.removeEventListener("afterprint", restoreTitle);
      };

      window.addEventListener("afterprint", restoreTitle);
      window.print();
      pushNotice("info", "PDF через печать", "В окне печати выберите сохранение в PDF.");
    } catch (error) {
      pushNotice("danger", "PDF не открыт", errorMessage(error));
    }
  }

  function resetDemo() {
    if (confirm("Очистить локальные данные и начать заново?")) {
      commitPlannerState(createInitialState());
      setImportWarnings([]);
    }
  }

  return (
    <main className="app">
      <NoticeViewport notices={notices} onDismiss={dismissNotice} />
      <FloatingActionMenu
        page={page}
        theme={theme}
        canUndo={canUndo}
        canRedo={canRedo}
        canAutoAssign={emptyAssignments > 0 && stats.length > 0}
        onUndo={undoPlannerState}
        onRedo={redoPlannerState}
        onAutoAssign={handleAutoAssignMonth}
        onPageChange={setPage}
        onPdfExport={handlePdfExport}
        onToggleTheme={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
      />
      <AppHeader
        theme={theme}
        excelInputRef={fileInputRef}
        jsonInputRef={jsonInputRef}
        onExcelImport={handleExcelImport}
        onJsonImport={handleJsonImport}
        onExcelExport={handleExcelExport}
        onJsonExport={handleJsonExport}
        onPdfExport={handlePdfExport}
        onReset={resetDemo}
        onThemeToggle={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
      />

      <nav className="page-tabs no-print" aria-label="Разделы приложения">
        <button className={clsx("tab-button", page === "schedule" && "active")} onClick={() => setPage("schedule")}>
          График
        </button>
        <button className={clsx("tab-button", page === "officers" && "active")} onClick={() => setPage("officers")}>
          Офицеры
        </button>
      </nav>

      {page === "schedule" ? (
        <div className="page-stack">
          <section className="dashboard-panel no-print">
            <section className="toolbar">
              <div className="month-control">
                <span className="control-label">Период графика</span>
                <div className="month-switcher">
                  <button className="icon-button" aria-label="Предыдущий месяц" onClick={() => setMonth(addMonths(state.selectedMonthId, -1))}>
                    <ChevronLeft size={18} />
                  </button>
                  <select value={state.selectedMonthId} onChange={(event) => setMonth(event.target.value)}>
                    {state.months.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                  <button className="icon-button" aria-label="Следующий месяц" onClick={() => setMonth(addMonths(state.selectedMonthId, 1))}>
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
              <div className="autosave">
                <span>Автосохранение</span>
                <strong>{new Date(state.updatedAt).toLocaleString("ru-RU")}</strong>
              </div>
              <div className="auto-schedule">
                <span>Автоматизация</span>
                <button type="button" onClick={handleAutoAssignMonth} disabled={emptyAssignments === 0 || stats.length === 0}>
                  Авторасстановка на месяц
                </button>
                <button type="button" className="secondary" onClick={undoPlannerState} disabled={!canUndo}>
                  <Undo2 size={16} />
                  Вернуть назад
                </button>
                <small>{autoAssignHint}</small>
              </div>
            </section>

            <section className="month-brief">
              <div>
                <span>Статус месяца</span>
                <strong>{monthStatus}</strong>
              </div>
              <div>
                <span>Ближайшие пустые даты</span>
                <strong>{emptyDates.length > 0 ? emptyDates.slice(0, 3).map(displayDay).join(", ") : "нет"}</strong>
              </div>
              <div>
                <span>Отметок без наряда</span>
                <strong>{noDutyDates.size}</strong>
              </div>
              <div>
                <span>История</span>
                <strong>{canUndo ? "можно откатить" : "без изменений"}</strong>
              </div>
            </section>

            {(warnings.length > 0 || importWarnings.length > 0) && (
              <section className="warnings">
                <AlertTriangle size={18} />
                <div>
                  <strong>Проверьте график</strong>
                  {[...warnings.map((warning) => warning.message), ...importWarnings].slice(0, 6).map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                  {warningCount > 6 && <small>Ещё предупреждений: {warningCount - 6}</small>}
                </div>
              </section>
            )}

            <section className="summary">
              <div className="summary-card primary">
                <Users size={22} />
                <div>
                  <strong>{stats.length}</strong>
                  <span>активных офицеров</span>
                </div>
              </div>
              <div className="summary-card">
                <strong>{completionPercent}%</strong>
                <span>{filledAssignments}/{activeAssignments.length} назначений</span>
              </div>
              <div className="summary-card">
                <strong>{emptyAssignments}</strong>
                <span>свободных слотов</span>
              </div>
              <div className={clsx("summary-card", warningCount > 0 && "summary-warning")}>
                <strong>{warningCount}</strong>
                <span>предупреждений</span>
              </div>
            </section>
          </section>

          <section className="schedule-grid print-area">
            {DUTY_KINDS.map((kind) => (
              <DutyTable key={kind.id} state={state} stats={stats} month={month} kind={kind.id} onAssignmentChange={updateSelectedAssignment} onNoDutyChange={updateNoDuty} onCopyOfficer={handleCopyOfficer} />
            ))}
          </section>

          <BalancePanel rows={balanceRows} />
        </div>
      ) : (
        <div className="page-stack officers-page">
          <OfficersPanel
            stats={stats}
            onAddOfficer={handleAddOfficer}
            onUpdateOfficer={handleUpdateOfficer}
            onRemoveOfficer={handleRemoveOfficer}
            onExportOfficers={handleOfficersExport}
            onCopyOfficer={handleCopyOfficer}
          />
        </div>
      )}
    </main>
  );
}
