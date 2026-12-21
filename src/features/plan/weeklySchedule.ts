import type {
  StudyCycleSlotSummary,
  StudyDayAvailability,
  StudyTaskSummary,
} from "../../shared/desktop/contracts";

export type WeeklyScheduleItem = {
  cyclePosition: number;
  subjectId: string;
  subjectName: string;
  plannedMinutes: number;
  alreadyScheduled: boolean;
  existingTaskId: string | null;
};

export type WeeklyScheduleDay = {
  weekday: number;
  label: string;
  isRest: boolean;
  availableMinutes: number;
  netStudyBudgetMinutes: number;
  scheduledMinutes: number;
  items: WeeklyScheduleItem[];
};

export type WeeklyScheduleProjection = {
  days: WeeklyScheduleDay[];
  totalCycleMinutes: number;
  totalAllocatedMinutes: number;
  unallocatedSlots: StudyCycleSlotSummary[];
};

const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

/**
 * Projeta os blocos do ciclo de estudos nos dias disponíveis da semana sem duplicar
 * compromissos. Cada bloco do ciclo aparece no máximo uma vez na agenda semanal.
 */
export function buildWeeklySchedule(
  availability: StudyDayAvailability[],
  cycleSlots: StudyCycleSlotSummary[],
  reviewReservePercent: number,
  existingTasksByWeekday?: Map<number, StudyTaskSummary[]>,
): WeeklyScheduleProjection {
  const orderedAvailability = [...availability].sort((a, b) => a.weekday - b.weekday);
  const days: WeeklyScheduleDay[] = orderedAvailability.map((day) => {
    const netBudget = day.isRest
      ? 0
      : Math.floor((day.availableMinutes * (100 - reviewReservePercent)) / 100);
    return {
      weekday: day.weekday,
      label: WEEKDAY_LABELS[day.weekday] ?? `Dia ${day.weekday}`,
      isRest: day.isRest,
      availableMinutes: day.availableMinutes,
      netStudyBudgetMinutes: netBudget,
      scheduledMinutes: 0,
      items: [],
    };
  });

  const unallocatedSlots: StudyCycleSlotSummary[] = [];
  let dayCursor = 0;

  for (const slot of cycleSlots) {
    let placed = false;
    for (let offset = 0; offset < days.length; offset += 1) {
      const index = (dayCursor + offset) % days.length;
      const day = days[index];
      if (day.isRest || day.netStudyBudgetMinutes <= 0) continue;

      const remaining = day.netStudyBudgetMinutes - day.scheduledMinutes;
      const canFit = remaining >= slot.plannedMinutes || (day.items.length === 0 && day.netStudyBudgetMinutes > 0);
      if (!canFit) continue;

      const existingTasks = existingTasksByWeekday?.get(day.weekday) ?? [];
      const matchingTask = existingTasks.find(
        (task) => task.subjectId === slot.subjectId && task.status !== "skipped",
      );

      day.items.push({
        cyclePosition: slot.position,
        subjectId: slot.subjectId,
        subjectName: slot.subjectName,
        plannedMinutes: slot.plannedMinutes,
        alreadyScheduled: Boolean(matchingTask),
        existingTaskId: matchingTask?.id ?? null,
      });
      day.scheduledMinutes += slot.plannedMinutes;
      dayCursor = (index + 1) % days.length;
      placed = true;
      break;
    }

    if (!placed) {
      unallocatedSlots.push(slot);
    }
  }

  return {
    days,
    totalCycleMinutes: cycleSlots.reduce((sum, slot) => sum + slot.plannedMinutes, 0),
    totalAllocatedMinutes: days.reduce((sum, day) => sum + day.scheduledMinutes, 0),
    unallocatedSlots,
  };
}

/**
 * Calcula a data ISO (YYYY-MM-DD) da semana atual para um dia da semana (0=Dom..6=Sáb).
 */
export function dateForWeekdayInCurrentWeek(referenceIsoDate: string, targetWeekday: number): string {
  const [year, month, day] = referenceIsoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  const currentWeekday = utcDate.getUTCDay();
  const delta = targetWeekday - currentWeekday;
  utcDate.setUTCDate(utcDate.getUTCDate() + delta);
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Calcula a próxima ocorrência (hoje ou nos próximos 6 dias) para um dia da semana (0=Dom..6=Sáb),
 * evitando agendar tarefas em dias que já passaram.
 */
export function nextOccurrenceDateForWeekday(referenceIsoDate: string, targetWeekday: number): string {
  const [year, month, day] = referenceIsoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  const currentWeekday = utcDate.getUTCDay();
  const rawDelta = targetWeekday - currentWeekday;
  const offset = rawDelta < 0 ? rawDelta + 7 : rawDelta;
  utcDate.setUTCDate(utcDate.getUTCDate() + offset);
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
