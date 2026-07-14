const UK_MONTHS = [
  "Січень",
  "Лютий",
  "Березень",
  "Квітень",
  "Травень",
  "Червень",
  "Липень",
  "Серпень",
  "Вересень",
  "Жовтень",
  "Листопад",
  "Грудень"
] as const;

const UK_DAYS = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] as const;

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function toDateId(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toMonthId(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function monthTitle(monthId: string): string {
  const [year, month] = monthId.split("-").map(Number);
  return `${UK_MONTHS[(month || 1) - 1]} ${year}`;
}

export function parseDateId(dateId: string): Date {
  const [year, month, day] = dateId.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function daysInMonth(monthId: string): Date[] {
  const [year, month] = monthId.split("-").map(Number);
  const last = new Date(year, month, 0).getDate();
  return Array.from({ length: last }, (_, idx) => new Date(year, month - 1, idx + 1));
}

export function displayDay(dateId: string): string {
  const d = parseDateId(dateId);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
}

export function displayWeekday(dateId: string): string {
  return UK_DAYS[parseDateId(dateId).getDay()];
}

export function dutyPeriod(dateId: string): string {
  const start = parseDateId(dateId);
  const next = new Date(start);
  next.setDate(start.getDate() + 1);
  return `${pad2(start.getDate())}.${pad2(start.getMonth() + 1)} 09:00→${pad2(next.getDate())}.${pad2(next.getMonth() + 1)} 09:00`;
}

export function addMonths(monthId: string, delta: number): string {
  const [year, month] = monthId.split("-").map(Number);
  return toMonthId(new Date(year, month - 1 + delta, 1));
}
