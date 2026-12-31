import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FiCheck, FiZap } from "react-icons/fi";
import {
  advanceStudyCycle,
  getDesktopErrorMessage,
  saveStudyPlanning,
} from "../../shared/api";
import type {
  StudyCycleSlotSummary,
  StudyDayAvailability,
  StudyPlanningSummary,
  SubjectSummary,
} from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  fieldClass,
  inputClass,
  selectClass,
} from "../../shared/ui/primitives";
import { weightPriorityProposal } from "./weightPriorityProposal";
import { WeeklySchedulePanel } from "./WeeklySchedulePanel";
import { dateKeyForTimezone } from "../../shared/date";

export function mapKnowledgeLevelToPriority(level: number): number {
  if (level <= 3) return 1;
  if (level <= 5) return 2;
  if (level <= 7) return 3;
  if (level <= 8) return 4;
  return 5;
}

type StudyCyclePanelProps = {
  preparationId: string;
  timezone: string;
  subjects: SubjectSummary[];
  planning: StudyPlanningSummary | null;
  isLoading: boolean;
  error: string | null;
  onChanged: (planning: StudyPlanningSummary) => void;
};

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DEFAULT_AVAILABILITY: StudyDayAvailability[] = WEEKDAYS.map((_, weekday) => ({
  weekday,
  availableMinutes: weekday > 0 && weekday < 6 ? 60 : 0,
  isRest: weekday === 0 || weekday === 6,
}));

export function StudyCyclePanel({
  preparationId,
  timezone,
  subjects,
  planning,
  isLoading,
  error,
  onChanged,
}: StudyCyclePanelProps) {
  const [availability, setAvailability] = useState<StudyDayAvailability[]>(DEFAULT_AVAILABILITY);
  const [priorities, setPriorities] = useState<Record<string, number>>({});
  const [reviewReservePercent, setReviewReservePercent] = useState(20);
  const [cycleSlots, setCycleSlots] = useState<StudyCycleSlotSummary[]>([]);
  const [cycleDirty, setCycleDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const setOperationError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setSavedMessage = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
  const [isWeightProposalOpen, setIsWeightProposalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"cycle" | "weekly">("cycle");
  const [isQuickGeneratorOpen, setIsQuickGeneratorOpen] = useState(false);
  const [knowledgeLevels, setKnowledgeLevels] = useState<Record<string, number>>({});
  const subjectSignature = subjects
    .map((subject) => `${subject.id}:${subject.priority}`)
    .join("|");

  useEffect(() => {
    if (planning?.preparationId !== preparationId) {
      return;
    }
    setAvailability(planning.availability);
    setReviewReservePercent(planning.reviewReservePercent);
    setCycleSlots(planning.cycleSlots);
    setCycleDirty(false);
    const planningPriorities = Object.fromEntries(
      planning.subjectPriorities.map((subject) => [subject.subjectId, subject.priority]),
    );
    setPriorities(
      Object.fromEntries(
        subjects.map((subject) => [subject.id, planningPriorities[subject.id] ?? subject.priority]),
      ),
    );
  }, [planning, preparationId, subjectSignature]);

  const weeklyMinutes = availability.reduce(
    (total, day) => total + day.availableMinutes,
    0,
  );
  const weeklyStudyMinutes = Math.floor(
    (weeklyMinutes * (100 - reviewReservePercent)) / 100,
  );
  const currentSlot = cycleSlots[planning?.cyclePosition ?? 0] ?? null;
  const weightProposal = weightPriorityProposal(subjects, priorities);
  const completedCycleMinutes = cycleSlots
    .slice(0, Math.min(planning?.cyclePosition ?? 0, cycleSlots.length))
    .reduce((sum, slot) => sum + slot.plannedMinutes, 0);
  const totalCycleMinutes = cycleSlots.reduce((sum, slot) => sum + slot.plannedMinutes, 0);
  const cycleProgressPercent =
    totalCycleMinutes > 0 ? Math.min(100, Math.round((completedCycleMinutes / totalCycleMinutes) * 100)) : 0;

  const handleQuickGenerate = async () => {
    const nextPriorities = Object.fromEntries(
      subjects.map((subject) => {
        const level = knowledgeLevels[subject.id] ?? 5;
        return [subject.id, mapKnowledgeLevelToPriority(level)];
      }),
    );
    setPriorities(nextPriorities);
    setOperationError(null);
    setSavedMessage(null);
    setIsSaving(true);
    try {
      const nextPlanning = await saveStudyPlanning({
        preparationId,
        availability,
        subjectPriorities: subjects.map((subject) => ({
          subjectId: subject.id,
          priority: nextPriorities[subject.id] ?? subject.priority,
        })),
        reviewReservePercent,
      });
      setCycleDirty(false);
      setIsQuickGeneratorOpen(false);
      onChanged(nextPlanning);
      setSavedMessage("Plano gerado automaticamente com base no seu nível de conhecimento e horas disponíveis.");
    } catch (saveError: unknown) {
      setOperationError(getDesktopErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const updateDay = (weekday: number, update: Partial<StudyDayAvailability>) => {
    setAvailability((current) =>
      current.map((day) => (day.weekday === weekday ? { ...day, ...update } : day)),
    );
    setSavedMessage(null);
  };

  const handleSave = async () => {
    setOperationError(null);
    setSavedMessage(null);
    setIsSaving(true);
    try {
      const nextPlanning = await saveStudyPlanning({
        preparationId,
        availability,
        subjectPriorities: subjects.map((subject) => ({
          subjectId: subject.id,
          priority: priorities[subject.id] ?? subject.priority,
        })),
        reviewReservePercent,
        cycleSlots: cycleDirty
          ? cycleSlots.map((slot) => ({
              subjectId: slot.subjectId,
              plannedMinutes: Math.max(15, slot.plannedMinutes || 15),
            }))
          : undefined,
      });
      setCycleDirty(false);
      onChanged(nextPlanning);
      setSavedMessage("Ritmo e prioridades salvos no Plano.");
    } catch (saveError: unknown) {
      setOperationError(getDesktopErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const updateCycleSlot = (index: number, update: Partial<StudyCycleSlotSummary>) => {
    setCycleSlots((current) =>
      current.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, ...update, position: slotIndex } : slot,
      ),
    );
    setCycleDirty(true);
    setSavedMessage(null);
  };

  const moveCycleSlot = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= cycleSlots.length) return;
    setCycleSlots((current) => {
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next.map((slot, position) => ({ ...slot, position }));
    });
    setCycleDirty(true);
    setSavedMessage(null);
  };

  const addCycleSlot = () => {
    if (subjects.length === 0) return;
    const subject = subjects[cycleSlots.length % subjects.length];
    if (!subject) return;
    const plannedMinutes = cycleSlots.reduce((total, slot) => total + slot.plannedMinutes, 0);
    if (plannedMinutes + 30 > weeklyStudyMinutes) {
      setOperationError("Não há minutos disponíveis para adicionar outro bloco ao ciclo.");
      return;
    }
    setCycleSlots((current) => [
      ...current,
      {
        position: current.length,
        subjectId: subject.id,
        subjectName: subject.name,
        priority: priorities[subject.id] ?? subject.priority,
        plannedMinutes: 30,
      },
    ]);
    setCycleDirty(true);
    setOperationError(null);
    setSavedMessage(null);
  };

  const removeCycleSlot = (index: number) => {
    if (cycleSlots.length <= 1) {
      setOperationError("O ciclo precisa manter ao menos um bloco.");
      return;
    }
    setCycleSlots((current) =>
      current.filter((_, slotIndex) => slotIndex !== index).map((slot, position) => ({ ...slot, position })),
    );
    setCycleDirty(true);
    setOperationError(null);
    setSavedMessage(null);
  };

  const resetCycle = () => {
    setCycleDirty(false);
    setSavedMessage("O ciclo será recalculado ao salvar.");
  };

  const handleAdvance = async () => {
    setOperationError(null);
    setSavedMessage(null);
    setIsAdvancing(true);
    try {
      const nextPlanning = await advanceStudyCycle({ preparationId });
      onChanged(nextPlanning);
    } catch (advanceError: unknown) {
      setOperationError(getDesktopErrorMessage(advanceError));
    } finally {
      setIsAdvancing(false);
    }
  };

  return (
    <section className="glass-card rounded-2xl p-5 shadow-xs" aria-labelledby="study-cycle-title">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Ciclo & Agenda</p>
          <h3 id="study-cycle-title" className="mt-1 font-heading text-xl font-bold text-ink">
            Ritmo e ciclo de estudos
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
            Alterne entre Ciclo contínuo e Agenda semanal, ou use o Gerador Rápido para distribuir automaticamente por nível de conhecimento.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-line bg-paper p-1 text-xs" role="tablist" aria-label="Modo de visualização do plano">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "cycle"}
              className={`rounded-lg px-3 py-1.5 font-bold transition-colors cursor-pointer ${
                viewMode === "cycle" ? "bg-blue-600 text-white shadow-xs" : "text-muted hover:text-ink"
              }`}
              onClick={() => setViewMode("cycle")}
            >
              Ciclo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "weekly"}
              className={`rounded-lg px-3 py-1.5 font-bold transition-colors cursor-pointer ${
                viewMode === "weekly" ? "bg-blue-600 text-white shadow-xs" : "text-muted hover:text-ink"
              }`}
              onClick={() => setViewMode("weekly")}
            >
              Agenda
            </button>
          </div>
          {subjects.length > 0 && (
            <button
              type="button"
              className={`${buttonSecondaryClass} inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs`}
              onClick={() => setIsQuickGeneratorOpen((open) => !open)}
            >
              {isQuickGeneratorOpen ? (
                "Fechar gerador"
              ) : (
                <>
                  <FiZap className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Gerador rápido</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {isQuickGeneratorOpen && subjects.length > 0 && (
        <section className="mt-4 grid gap-4 rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4" aria-label="Gerador rápido de plano em 3 passos">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">Gerador rápido · 3 passos</p>
              <p className="mt-0.5 text-xs text-muted">1) Dê sua nota (0–10) por disciplina · 2) Ajuste horas por dia · 3) Gere o plano.</p>
            </div>
            <span className="rounded-full border border-blue-500/30 bg-card px-3 py-1 font-mono text-xs font-bold text-ink">
              Total semanal: {formatMinutes(weeklyMinutes)} ({formatMinutes(weeklyStudyMinutes)} estudo)
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((subject) => {
              const level = knowledgeLevels[subject.id] ?? 5;
              return (
                <label key={subject.id} className="grid gap-1.5 rounded-xl border border-line bg-card px-3 py-2.5 text-xs">
                  <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                    <span className="truncate">{subject.name}</span>
                    <span className="font-mono text-blue-600">{level}/10</span>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="1"
                    value={level}
                    onChange={(event) =>
                      setKnowledgeLevels((current) => ({ ...current, [subject.id]: Number(event.target.value) }))
                    }
                    className="w-full accent-blue-600"
                  />
                  <span className="text-[10px] text-muted">
                    {level <= 3 ? "Prioridade alta (mais blocos)" : level <= 6 ? "Prioridade média" : "Prioridade menor (manutenção)"}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="grid gap-2 border-t border-line/70 pt-3">
            <p className="text-xs font-semibold text-ink">2) Horas disponíveis por dia da semana</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {availability.map((day) => {
                const dayLabel = WEEKDAYS[day.weekday] ?? `D${day.weekday}`;
                const hours = day.isRest ? 0 : Math.round((day.availableMinutes / 60) * 10) / 10;
                return (
                  <label key={day.weekday} className="grid gap-1 rounded-xl border border-line bg-card px-2.5 py-2 text-xs">
                    <span className="font-semibold text-ink">{dayLabel}</span>
                    <input
                      type="number"
                      min="0"
                      max="16"
                      step="0.5"
                      aria-label={`Horas disponíveis em ${dayLabel}`}
                      value={hours}
                      onChange={(event) => {
                        const parsed = Math.max(0, Math.min(16, Number(event.target.value) || 0));
                        updateDay(day.weekday, {
                          isRest: parsed === 0,
                          availableMinutes: Math.round(parsed * 60),
                        });
                      }}
                      className="w-full rounded-lg border border-line bg-paper px-2 py-1 font-mono text-xs text-ink"
                    />
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
            <button type="button" className={`${buttonQuietClass} min-h-9 px-3 text-xs`} onClick={() => setIsQuickGeneratorOpen(false)} disabled={isSaving}>
              Cancelar
            </button>
            <button type="button" className={`${buttonPrimaryClass} min-h-9 px-4 text-xs`} onClick={() => void handleQuickGenerate()} disabled={isSaving}>
              {isSaving ? "Gerando plano..." : "Gerar plano"}
            </button>
          </div>
        </section>
      )}

      {cycleSlots.length > 0 && (
        <div className="mt-4 grid gap-2 rounded-xl border border-line bg-paper/60 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              Progresso do ciclo: <span className="font-mono">{formatMinutes(completedCycleMinutes)} / {formatMinutes(totalCycleMinutes)}</span>
            </span>
            <span className="font-mono font-bold text-blue-600">{cycleProgressPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-paper-deep">
            <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${cycleProgressPercent}%` }} />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        {availability.map((day) => (
          <div key={day.weekday} className="rounded-xl border border-line bg-paper/55 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">{WEEKDAYS[day.weekday]}</span>
              <label className="flex items-center gap-1 text-[10px] font-semibold text-muted">
                <input
                  type="checkbox"
                  checked={day.isRest}
                  onChange={(event) =>
                    updateDay(day.weekday, {
                      isRest: event.target.checked,
                      availableMinutes: event.target.checked ? 0 : Math.max(day.availableMinutes, 30),
                    })
                  }
                  className="size-3.5 accent-blue-600"
                />
                Folga
              </label>
            </div>
            <label className={`${fieldClass} mt-3`}>
              Minutos
              <input
                className={`${inputClass} mt-1`}
                type="number"
                min="0"
                max="1440"
                step="30"
                value={day.availableMinutes}
                onChange={(event) =>
                  updateDay(day.weekday, {
                    availableMinutes: Math.min(1440, Math.max(0, Number(event.target.value) || 0)),
                    isRest: false,
                  })
                }
                disabled={day.isRest || isSaving}
              />
            </label>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-paper/45 p-3">
        <label className={`${fieldClass} min-w-56`}>
          Reserva para revisões
          <select
            className={`${selectClass} mt-1`}
            value={reviewReservePercent}
            onChange={(event) => {
              setReviewReservePercent(Number(event.target.value));
              setSavedMessage(null);
            }}
            disabled={isSaving || isAdvancing}
          >
            {[0, 10, 20, 30, 40, 50, 60, 70, 80].map((percent) => (
              <option key={percent} value={percent}>{percent}% da disponibilidade</option>
            ))}
          </select>
        </label>
        <p className="max-w-xl text-[11px] leading-relaxed text-muted">
          Essa parcela fica fora da geração do ciclo principal e mantém espaço para revisões vencidas.
        </p>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="font-heading text-sm font-bold text-ink">Prioridade no ciclo</h4>
              <p className="mt-1 text-[11px] text-muted">Use 1 para prioridade máxima e 5 para menor prioridade no ciclo.</p>
            </div>
            <button
              type="button"
              className={buttonPrimaryClass}
              onClick={() => void handleSave()}
              disabled={isSaving || isAdvancing || subjects.length === 0}
            >
              {isSaving ? "Salvando..." : "Salvar ciclo"}
            </button>
          </div>
          <div className="mt-3 grid gap-2">
            <details className="rounded-xl border border-line bg-paper/45 p-3" open={isWeightProposalOpen} onToggle={(event) => setIsWeightProposalOpen(event.currentTarget.open)}>
              <summary className="cursor-pointer text-xs font-semibold text-ink">Prévia: priorizar pelo peso cadastrado</summary>
              <p className="mt-2 text-xs text-muted">Sugere prioridade 1 para os assuntos com maior peso informado; empates recebem a mesma sugestão. Os demais valores permanecem como estão. Confirme se os pesos refletem o edital atual.</p>
              {weightProposal.length ? <>
                <ul className="mt-2 grid gap-1 text-xs text-ink">{weightProposal.map((change) => <li key={change.subjectId}>{change.name} · peso {change.weight}: prioridade {change.previous} → {change.suggested}</li>)}</ul>
                <button type="button" className={`${buttonSecondaryClass} mt-3`} disabled={isSaving || isAdvancing} onClick={() => {
                  setPriorities((current) => ({ ...current, ...Object.fromEntries(weightProposal.map((change) => [change.subjectId, change.suggested])) }));
                  setSavedMessage("Sugestão aplicada apenas ao formulário. Revise os valores e use Salvar ciclo para confirmar.");
                  setIsWeightProposalOpen(false);
                }}>Usar estes valores no formulário</button>
                <p className="mt-2 text-xs text-muted">{cycleDirty ? "Ao salvar, os blocos editados manualmente serão mantidos." : "Ao salvar, o ciclo será recalculado dentro da disponibilidade e reserva informadas."}</p>
              </> : <p className="mt-2 text-xs text-muted">Cadastre pesos na seção Edital, regras e pesos; se os maiores pesos já estiverem na prioridade 1, não há mudanças a sugerir.</p>}
            </details>
            {subjects.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-4 text-xs text-muted">
                Cadastre uma disciplina para definir prioridades.
              </p>
            ) : (
              subjects.map((subject) => (
                <label key={subject.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper/45 px-3 py-2">
                  <span className="min-w-0 truncate text-xs font-semibold text-ink">{subject.name}</span>
                  <select
                    className={`${selectClass} w-32 shrink-0 py-1.5 text-xs`}
                    value={priorities[subject.id] ?? subject.priority}
                    onChange={(event) => {
                      setPriorities((current) => ({ ...current, [subject.id]: Number(event.target.value) }));
                      setSavedMessage(null);
                    }}
                    disabled={isSaving || isAdvancing}
                    aria-label={`Prioridade de ${subject.name}`}
                  >
                    <option value="1">1 · Alta</option>
                    <option value="2">2 · Forte</option>
                    <option value="3">3 · Normal</option>
                    <option value="4">4 · Baixa</option>
                    <option value="5">5 · Menor</option>
                  </select>
                </label>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-paper/55 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="font-heading text-sm font-bold text-ink">Próxima posição</h4>
              <p className="mt-1 text-[11px] text-muted">
                {cycleSlots.length ? `${cycleSlots.length} blocos neste ciclo` : "O ciclo ainda não foi gerado"}
              </p>
            </div>
            <button
              type="button"
              className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`}
              onClick={addCycleSlot}
              disabled={isSaving || isAdvancing || subjects.length === 0 || weeklyStudyMinutes < 30}
            >
              + Adicionar bloco
            </button>
          </div>
          {viewMode === "weekly" ? (
            <WeeklySchedulePanel
              preparationId={preparationId}
              referenceDate={dateKeyForTimezone(timezone)}
              availability={availability}
              cycleSlots={cycleSlots}
              reviewReservePercent={reviewReservePercent}
              onTaskScheduled={() => {
                if (planning) onChanged(planning);
              }}
            />
          ) : cycleSlots.length === 0 ? (
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Salve a disponibilidade e as prioridades para criar o primeiro ciclo.
            </p>
          ) : (
            <div className="mt-4 grid max-h-96 gap-2 overflow-y-auto pr-1">
              {cycleSlots.map((slot, index) => {
                const isDoneInCycle = index < (planning?.cyclePosition ?? 0);
                const isCurrentInCycle = index === (planning?.cyclePosition ?? 0);
                return (
                <div
                  key={`${slot.subjectId}-${index}`}
                  className={`grid grid-cols-[auto_minmax(0,1fr)_78px_auto] items-center gap-2 rounded-xl border p-2 ${
                    isCurrentInCycle
                      ? "border-blue-500/40 bg-blue-500/10"
                      : isDoneInCycle
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-line bg-card"
                  }`}
                >
                  <span className={`flex size-6 items-center justify-center rounded-full font-mono text-[10px] font-bold ${isDoneInCycle ? "bg-emerald-600 text-white" : isCurrentInCycle ? "bg-blue-600 text-white" : "bg-paper-deep text-muted"}`}>
                    {isDoneInCycle ? <FiCheck className="size-3.5" aria-hidden="true" /> : index + 1}
                  </span>
                  <select
                    className={`${selectClass} min-w-0 py-1.5 text-xs`}
                    value={slot.subjectId}
                    onChange={(event) => {
                      const subject = subjects.find((item) => item.id === event.target.value);
                      if (subject) updateCycleSlot(index, { subjectId: subject.id, subjectName: subject.name, priority: subject.priority });
                    }}
                    disabled={isSaving || isAdvancing}
                    aria-label={`Assunto do bloco ${index + 1}`}
                  >
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>{subject.name}</option>
                    ))}
                  </select>
                  <input
                    className={`${inputClass} px-2 py-1.5 text-xs`}
                    type="number"
                    min="5"
                    max="1440"
                    step="5"
                    value={slot.plannedMinutes === 0 ? "" : slot.plannedMinutes}
                    onChange={(event) => {
                      const raw = event.target.value;
                      if (raw === "") {
                        updateCycleSlot(index, { plannedMinutes: 0 });
                        return;
                      }
                      const parsed = Number(raw);
                      if (Number.isFinite(parsed)) {
                        updateCycleSlot(index, { plannedMinutes: Math.min(1440, Math.max(0, Math.trunc(parsed))) });
                      }
                    }}
                    onBlur={() => {
                      if (slot.plannedMinutes < 5) {
                        updateCycleSlot(index, { plannedMinutes: 5 });
                      }
                    }}
                    disabled={isSaving || isAdvancing}
                    aria-label={`Duração do bloco ${index + 1}`}
                  />
                  <div className="flex items-center gap-1">
                    <button type="button" className="rounded-md px-1.5 py-1 text-xs text-muted hover:bg-paper-deep disabled:opacity-40" onClick={() => moveCycleSlot(index, -1)} disabled={index === 0 || isSaving || isAdvancing} aria-label="Mover bloco para cima">↑</button>
                    <button type="button" className="rounded-md px-1.5 py-1 text-xs text-muted hover:bg-paper-deep disabled:opacity-40" onClick={() => moveCycleSlot(index, 1)} disabled={index === cycleSlots.length - 1 || isSaving || isAdvancing} aria-label="Mover bloco para baixo">↓</button>
                    <button type="button" className={`${buttonQuietClass} px-1.5 py-1 text-xs`} onClick={() => removeCycleSlot(index)} disabled={cycleSlots.length <= 1 || isSaving || isAdvancing} aria-label={`Remover bloco ${index + 1}`}>×</button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`} onClick={resetCycle} disabled={!cycleSlots.length || isSaving || isAdvancing}>Recalcular ciclo</button>
            <button type="button" className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`} onClick={() => void handleAdvance()} disabled={isSaving || isAdvancing || !cycleSlots.length}>
              {isAdvancing ? "Avançando..." : "Avançar posição"}
            </button>
          </div>
          {currentSlot && (
            <p className="mt-3 text-[11px] text-muted">Próximo: <strong className="text-ink">{currentSlot.subjectName}</strong> · {currentSlot.plannedMinutes} min</p>
          )}
          {planning?.warning && (
            <p className="mt-3 text-[11px] leading-relaxed text-orange-700">{planning.warning}</p>
          )}
        </div>
      </div>
    </section>
  );
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes} min`;
  if (remainingMinutes === 0) return `${hours} h`;
  return `${hours} h ${remainingMinutes} min`;
}
