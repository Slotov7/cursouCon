import { useEffect, useMemo, useState } from "react";
import {
  createStudyTask,
  getDailyPlan,
  getDesktopErrorMessage,
} from "../../shared/desktop/commands";
import type {
  StudyCycleSlotSummary,
  StudyDayAvailability,
  StudyTaskSummary,
} from "../../shared/desktop/contracts";
import { buttonSecondaryClass } from "../../shared/ui/primitives";
import {
  buildWeeklySchedule,
  nextOccurrenceDateForWeekday,
  type WeeklyScheduleItem,
} from "./weeklySchedule";

type WeeklySchedulePanelProps = {
  preparationId: string;
  referenceDate: string;
  availability: StudyDayAvailability[];
  cycleSlots: StudyCycleSlotSummary[];
  reviewReservePercent: number;
  onTaskScheduled: () => void;
};

export function WeeklySchedulePanel({
  preparationId,
  referenceDate,
  availability,
  cycleSlots,
  reviewReservePercent,
  onTaskScheduled,
}: WeeklySchedulePanelProps) {
  const [scheduledKeys, setScheduledKeys] = useState<Set<string>>(() => new Set());
  const [existingTasksByWeekday, setExistingTasksByWeekday] = useState<Map<number, StudyTaskSummary[]>>(
    () => new Map(),
  );
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const weekdays = [0, 1, 2, 3, 4, 5, 6];
    Promise.all(
      weekdays.map(async (weekday) => {
        const targetDate = nextOccurrenceDateForWeekday(referenceDate, weekday);
        const plan = await getDailyPlan(targetDate);
        return [
          weekday,
          plan.tasks.filter((task) => task.preparationId === preparationId),
        ] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) {
          setExistingTasksByWeekday(new Map(entries));
        }
      })
      .catch(() => {
        // Mantém deduplicação local se a leitura opcional falhar.
      });

    return () => {
      cancelled = true;
    };
  }, [preparationId, referenceDate]);

  const projection = useMemo(
    () =>
      buildWeeklySchedule(
        availability,
        cycleSlots,
        reviewReservePercent,
        existingTasksByWeekday,
      ),
    [availability, cycleSlots, existingTasksByWeekday, reviewReservePercent],
  );

  const handleScheduleItem = async (weekday: number, item: WeeklyScheduleItem) => {
    const key = `${weekday}:${item.cyclePosition}:${item.subjectId}`;
    if (scheduledKeys.has(key) || item.alreadyScheduled) return;
    setPendingKey(key);
    setError(null);
    setFeedback(null);
    try {
      const scheduledFor = nextOccurrenceDateForWeekday(referenceDate, weekday);
      await createStudyTask({
        preparationId,
        subjectId: item.subjectId,
        title: `Estudar ${item.subjectName}`,
        objective: "Bloco projetado da agenda semanal (mesmo compromisso do ciclo).",
        plannedMinutes: item.plannedMinutes,
        scheduledFor,
        materialId: null,
      });
      setScheduledKeys((current) => new Set(current).add(key));
      const refreshed = await getDailyPlan(scheduledFor).catch(() => null);
      if (refreshed) {
        setExistingTasksByWeekday((current) => {
          const next = new Map(current);
          next.set(
            weekday,
            refreshed.tasks.filter((task) => task.preparationId === preparationId),
          );
          return next;
        });
      }
      setFeedback(`Bloco de ${item.subjectName} agendado para ${scheduledFor} sem duplicar o ciclo.`);
      onTaskScheduled();
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <div className="mt-4 grid gap-3">
      <p className="rounded-xl border border-blue-500/20 bg-blue-500/5 px-3 py-2 text-[11px] leading-relaxed text-muted">
        Visão alternativa do mesmo ciclo ({projection.totalAllocatedMinutes} min distribuídos nos dias úteis). Cada bloco aparece uma única vez e não é contado duas vezes entre agenda e ciclo.
      </p>

      {error && (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      {feedback && (
        <p className="rounded-xl border border-success-line bg-success-soft px-3 py-2 text-xs text-forest-ink" role="status">
          {feedback}
        </p>
      )}

      {cycleSlots.length === 0 ? (
        <p className="text-xs text-muted">
          Salve sua disponibilidade e prioridades para projetar a agenda semanal.
        </p>
      ) : (
        <div className="grid max-h-96 gap-2 overflow-y-auto pr-1">
          {projection.days.map((day) => {
            const targetDate = nextOccurrenceDateForWeekday(referenceDate, day.weekday);
            return (
              <div key={day.weekday} className="rounded-xl border border-line bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    {day.label} <span className="font-normal text-muted">· {targetDate}</span>
                  </span>
                  <span className="text-[11px] text-muted">
                    {day.isRest
                      ? "Descanso"
                      : `${day.scheduledMinutes} / ${day.netStudyBudgetMinutes} min líquidos`}
                  </span>
                </div>
                {day.items.length > 0 ? (
                  <div className="mt-2 grid gap-1.5">
                    {day.items.map((item) => {
                      const key = `${day.weekday}:${item.cyclePosition}:${item.subjectId}`;
                      const isAlreadyScheduled = item.alreadyScheduled || scheduledKeys.has(key);
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-paper/70 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-ink">{item.subjectName}</span>
                            <span className="ml-2 text-muted">{item.plannedMinutes} min</span>
                          </div>
                          <button
                            type="button"
                            className={`${buttonSecondaryClass} px-2 py-1 text-[11px]`}
                            disabled={isAlreadyScheduled || pendingKey === key}
                            onClick={() => void handleScheduleItem(day.weekday, item)}
                          >
                            {isAlreadyScheduled
                              ? "Já agendado"
                              : pendingKey === key
                                ? "Agendando..."
                                : "Agendar dia"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : !day.isRest ? (
                  <p className="mt-1 text-[11px] text-muted">Sem blocos alocados neste dia.</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {projection.unallocatedSlots.length > 0 && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">
          {projection.unallocatedSlots.length} bloco(s) do ciclo ficaram sem dia disponível nesta semana. Ajuste os minutos disponíveis para alocá-los.
        </p>
      )}
    </div>
  );
}
