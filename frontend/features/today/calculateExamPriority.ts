import type { DailyPlan, PreparationSummary, StudyPlanningSummary, SubjectSummary } from "../../shared/desktop/contracts";

export type ExamPriority = {
  subject: SubjectSummary;
  daysRemaining: number;
  availableMinutes: number | null;
  plannedMinutes: number;
  isRest: boolean;
};

export function examPriority(date: string, preparation: PreparationSummary, subjects: SubjectSummary[], planning: StudyPlanningSummary, dailyPlan: DailyPlan): ExamPriority | null {
  if (!preparation.examDate) return null;
  const today = new Date(`${date}T00:00:00Z`);
  const exam = new Date(`${preparation.examDate}T00:00:00Z`);
  if (Number.isNaN(today.getTime()) || Number.isNaN(exam.getTime()) || today.toISOString().slice(0, 10) !== date || exam.toISOString().slice(0, 10) !== preparation.examDate) return null;
  const daysRemaining = (exam.getTime() - today.getTime()) / 86_400_000;
  if (daysRemaining < 0 || daysRemaining > 30) return null;
  const subject = subjects.filter((item) => item.preparationId === preparation.id && item.examWeight !== null)
    .sort((left, right) => (right.examWeight ?? 0) - (left.examWeight ?? 0) || left.position - right.position || left.id.localeCompare(right.id))[0];
  if (!subject) return null;
  const availability = planning.updatedAt ? planning.availability.find((day) => day.weekday === today.getUTCDay()) : undefined;
  const plannedMinutes = dailyPlan.tasks.filter((task) => task.status !== "skipped").reduce((sum, task) => sum + task.plannedMinutes, 0);
  return { subject, daysRemaining, availableMinutes: availability ? Math.max(0, availability.availableMinutes - plannedMinutes) : null, plannedMinutes, isRest: availability?.isRest ?? false };
}
