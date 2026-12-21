import type { StudyTaskSummary } from "../../shared/desktop/contracts";

export type StudyDayAdjustmentProposal = {
  keptTasks: StudyTaskSummary[];
  rescheduledTasks: StudyTaskSummary[];
  suggestedMinutesForFirstTask: number | null;
};

export function proposeStudyDayAdjustment(
  tasks: StudyTaskSummary[],
  availableMinutes: number,
  activeTaskId: string | null = null,
): StudyDayAdjustmentProposal | null {
  if (!Number.isInteger(availableMinutes) || availableMinutes < 1 || availableMinutes > 1_440) {
    return null;
  }

  const pendingTasks = tasks.filter(
    (task) =>
      (task.status === "pending" || task.status === "partial") &&
      task.id !== activeTaskId,
  );
  if (pendingTasks.length < 2) return null;

  const keptTasks: StudyTaskSummary[] = [];
  let remainingMinutes = availableMinutes;
  let suggestedMinutesForFirstTask: number | null = null;
  let firstTaskDoesNotFit = false;

  for (const task of pendingTasks) {
    if (keptTasks.length === 0) {
      keptTasks.push(task);
      suggestedMinutesForFirstTask = Math.min(task.plannedMinutes, availableMinutes);
      remainingMinutes = Math.max(0, availableMinutes - task.plannedMinutes);
      firstTaskDoesNotFit = task.plannedMinutes > availableMinutes;
      continue;
    }

    if (firstTaskDoesNotFit || task.plannedMinutes > remainingMinutes) break;
    keptTasks.push(task);
    remainingMinutes -= task.plannedMinutes;
  }

  const keptIds = new Set(keptTasks.map((task) => task.id));
  const rescheduledTasks = pendingTasks.filter((task) => !keptIds.has(task.id));

  return {
    keptTasks,
    rescheduledTasks,
    suggestedMinutesForFirstTask,
  };
}

export function nextCalendarDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("A data do plano não é válida.");
  }
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}
