import type { StudyTaskSummary } from "../../shared/desktop/contracts";

export type WeeklyRoutineItem = {
  id: string;
  /** 0 = Domingo, 1 = Segunda, ..., 6 = Sábado */
  weekday: number;
  subjectId: string | null;
  subjectName: string;
  plannedMinutes: number;
};

export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const WEEKDAY_SHORT: Record<number, string> = {
  0: "Dom",
  1: "Seg",
  2: "Ter",
  3: "Qua",
  4: "Qui",
  5: "Sex",
  6: "Sáb",
};

export const WEEKDAY_FULL: Record<number, string> = {
  0: "Domingo",
  1: "Segunda",
  2: "Terça",
  3: "Quarta",
  4: "Quinta",
  5: "Sexta",
  6: "Sábado",
};

export function getWeekdayFromIsoDate(dateIso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return new Date().getDay();
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month, day, 12, 0, 0)).getUTCDay();
}

function normalizeLabel(value: string): string {
  return value.trim().toLocaleLowerCase("pt-BR");
}

/**
 * Retorna os itens da rotina semanal previstos para o dia da semana da data informada
 * que ainda não foram iniciados ou agendados explicitamente em `existingTasks`.
 */
export function getPendingRoutineItemsForDate(
  items: readonly WeeklyRoutineItem[],
  dateIso: string,
  existingTasks: readonly StudyTaskSummary[],
): WeeklyRoutineItem[] {
  const weekday = getWeekdayFromIsoDate(dateIso);
  const todaysItems = items.filter((item) => item.weekday === weekday);
  if (todaysItems.length === 0) return [];

  return todaysItems.filter((item) => {
    const normName = normalizeLabel(item.subjectName);
    const alreadyExists = existingTasks.some((task) => {
      if (item.subjectId && task.subjectId === item.subjectId) return true;
      if (task.subjectName && normalizeLabel(task.subjectName) === normName) return true;
      if (normalizeLabel(task.title).includes(normName)) return true;
      return false;
    });
    return !alreadyExists;
  });
}
