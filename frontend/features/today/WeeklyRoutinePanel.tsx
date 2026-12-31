import { useState, type FormEvent } from "react";
import { FiCalendar, FiPlus, FiX } from "react-icons/fi";
import type { SubjectSummary } from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  inputClass,
  selectClass,
} from "../../shared/ui/primitives";
import {
  WEEKDAY_FULL,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT,
  type WeeklyRoutineItem,
} from "./weeklyRoutine";

type WeeklyRoutinePanelProps = {
  items: WeeklyRoutineItem[];
  todayWeekday: number;
  subjects: SubjectSummary[];
  weeklyGoalMinutes: number;
  monthlyGoalMinutes: number;
  reviewIntervalsDays: number[];
  onAddItems: (newItems: WeeklyRoutineItem[]) => void;
  onRemoveItem: (id: string) => void;
  onSaveGoalsAndReviews: (next: {
    weeklyGoalMinutes: number;
    monthlyGoalMinutes: number;
    reviewIntervalsDays: number[];
  }) => void;
};

const REVIEW_PRESETS: Array<{ label: string; days: number[] }> = [
  { label: "1 · 7 · 30 dias", days: [1, 7, 30] },
  { label: "1 · 7 · 15 · 30 dias", days: [1, 7, 15, 30] },
  { label: "1 · 3 · 7 · 14 · 30 dias", days: [1, 3, 7, 14, 30] },
];

export function WeeklyRoutinePanel({
  items,
  todayWeekday,
  subjects,
  weeklyGoalMinutes,
  monthlyGoalMinutes,
  reviewIntervalsDays,
  onAddItems,
  onRemoveItem,
  onSaveGoalsAndReviews,
}: WeeklyRoutinePanelProps) {
  const [selectedDays, setSelectedDays] = useState<number[]>([todayWeekday]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id ?? "__custom__");
  const [customName, setCustomName] = useState("");
  const [minutes, setMinutes] = useState("60");
  const [weeklyHoursDraft, setWeeklyHoursDraft] = useState(String(Math.round(weeklyGoalMinutes / 60)));
  const [monthlyHoursDraft, setMonthlyHoursDraft] = useState(String(Math.round(monthlyGoalMinutes / 60)));
  const [formError, setFormError] = useState<string | null>(null);

  const toggleDay = (day: number) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day],
    );
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (selectedDays.length === 0) {
      setFormError("Escolha pelo menos um dia da semana.");
      return;
    }

    const chosenSubject =
      selectedSubjectId !== "__custom__"
        ? subjects.find((item) => item.id === selectedSubjectId) ?? null
        : null;
    const label = (chosenSubject ? chosenSubject.name : customName).trim();
    if (!label) {
      setFormError("Escolha uma disciplina ou digite o nome dela.");
      return;
    }

    const parsedMinutes = Math.min(480, Math.max(5, Math.round(Number(minutes) || 60)));
    const created: WeeklyRoutineItem[] = selectedDays.map((weekday) => ({
      id: `${Date.now()}-${weekday}-${Math.random().toString(36).slice(2, 7)}`,
      weekday,
      subjectId: chosenSubject?.id ?? null,
      subjectName: label,
      plannedMinutes: parsedMinutes,
    }));

    setFormError(null);
    onAddItems(created);
    if (!chosenSubject) setCustomName("");
  };

  return (
    <div className="mt-4 grid gap-4 rounded-2xl border border-blue-500/25 bg-paper/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FiCalendar className="size-4 text-blue-500" aria-hidden="true" />
          <div>
            <h4 className="text-sm font-bold text-ink">Rotina fixa da semana</h4>
            <p className="text-[11px] text-muted">
              Defina quais disciplinas estudar em cada dia — elas aparecem automaticamente em <strong>Hoje</strong>.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dias da semana">
          {WEEKDAY_ORDER.map((day) => {
            const active = selectedDays.includes(day);
            const isToday = day === todayWeekday;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDay(day)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "border border-line bg-card text-muted hover:text-ink"
                }`}
              >
                {WEEKDAY_SHORT[day]}
                {isToday ? " · hoje" : ""}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subjects.length > 0 && (
            <select
              aria-label="Disciplina da rotina"
              className={`${selectClass} min-h-9 min-w-44 flex-1 text-xs`}
              value={selectedSubjectId}
              onChange={(event) => setSelectedSubjectId(event.target.value)}
            >
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
              <option value="__custom__">Outra disciplina (digitar)...</option>
            </select>
          )}
          {(subjects.length === 0 || selectedSubjectId === "__custom__") && (
            <input
              type="text"
              aria-label="Nome da disciplina"
              className={`${inputClass} min-h-9 min-w-44 flex-1 text-xs`}
              placeholder="Ex.: Português, Direito Constitucional..."
              value={customName}
              onChange={(event) => setCustomName(event.target.value)}
            />
          )}
          <div className="relative w-24 shrink-0">
            <input
              type="number"
              aria-label="Minutos de estudo"
              min={5}
              max={480}
              step={5}
              className={`${inputClass} min-h-9 px-2.5 pr-9 text-xs tabular-nums`}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
            <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[11px] text-muted">
              min
            </span>
          </div>
          <button
            type="submit"
            className={`${buttonPrimaryClass} inline-flex min-h-9 items-center gap-1.5 px-3 text-xs`}
          >
            <FiPlus className="size-3.5" aria-hidden="true" />
            <span>Adicionar</span>
          </button>
        </div>

        {formError && (
          <p className="text-xs font-medium text-red-500" role="alert">
            {formError}
          </p>
        )}
      </form>

      {/* Grade da semana */}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-7">
        {WEEKDAY_ORDER.map((day) => {
          const dayItems = items.filter((item) => item.weekday === day);
          const isToday = day === todayWeekday;
          return (
            <div
              key={day}
              className={`rounded-xl border p-2.5 ${
                isToday ? "border-blue-500/40 bg-blue-500/5" : "border-line bg-card/70"
              }`}
            >
              <p className={`text-[11px] font-bold ${isToday ? "text-blue-500" : "text-muted"}`}>
                {WEEKDAY_FULL[day]}
              </p>
              {dayItems.length === 0 ? (
                <p className="mt-1.5 text-[11px] text-muted/60">—</p>
              ) : (
                <ul className="mt-1.5 grid gap-1">
                  {dayItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-1 rounded-lg border border-line bg-paper px-2 py-1 text-[11px]"
                    >
                      <span className="min-w-0 truncate font-medium text-ink" title={`${item.subjectName} · ${item.plannedMinutes} min`}>
                        {item.subjectName} <span className="font-mono text-[10px] text-muted">{item.plannedMinutes}m</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        className="shrink-0 text-muted hover:text-red-500 cursor-pointer"
                        aria-label={`Remover ${item.subjectName} de ${WEEKDAY_FULL[day]}`}
                      >
                        <FiX className="size-3" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Metas de horas e régua de revisões automáticas */}
      <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
        <label className="grid gap-1 text-[11px] font-semibold text-muted">
          Meta semanal (horas)
          <input
            type="number"
            min={1}
            max={168}
            className={`${inputClass} min-h-8 px-2.5 text-xs tabular-nums`}
            value={weeklyHoursDraft}
            onChange={(event) => setWeeklyHoursDraft(event.target.value)}
            onBlur={() => {
              const hrs = Math.min(168, Math.max(1, Math.round(Number(weeklyHoursDraft) || 20)));
              setWeeklyHoursDraft(String(hrs));
              onSaveGoalsAndReviews({
                weeklyGoalMinutes: hrs * 60,
                monthlyGoalMinutes,
                reviewIntervalsDays,
              });
            }}
          />
        </label>
        <label className="grid gap-1 text-[11px] font-semibold text-muted">
          Meta mensal (horas)
          <input
            type="number"
            min={2}
            max={744}
            className={`${inputClass} min-h-8 px-2.5 text-xs tabular-nums`}
            value={monthlyHoursDraft}
            onChange={(event) => setMonthlyHoursDraft(event.target.value)}
            onBlur={() => {
              const hrs = Math.min(744, Math.max(2, Math.round(Number(monthlyHoursDraft) || 80)));
              setMonthlyHoursDraft(String(hrs));
              onSaveGoalsAndReviews({
                weeklyGoalMinutes,
                monthlyGoalMinutes: hrs * 60,
                reviewIntervalsDays,
              });
            }}
          />
        </label>
        <div className="grid gap-1 text-[11px] font-semibold text-muted">
          <span>Revisões automáticas</span>
          <div className="flex flex-wrap gap-1">
            {REVIEW_PRESETS.map((preset) => {
              const isSelected = preset.days.join(",") === reviewIntervalsDays.join(",");
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onSaveGoalsAndReviews({
                      weeklyGoalMinutes,
                      monthlyGoalMinutes,
                      reviewIntervalsDays: preset.days,
                    })
                  }
                  className={`rounded-lg px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                    isSelected
                      ? "bg-blue-600 text-white"
                      : "border border-line bg-card text-muted hover:text-ink"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
