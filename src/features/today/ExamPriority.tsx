import { useEffect, useState } from "react";
import { getDesktopErrorMessage, getStudyPlanning } from "../../shared/desktop/commands";
import type { DailyPlan, StudyPlan, StudyPlanningSummary } from "../../shared/desktop/contracts";
import { buttonSecondaryClass, Eyebrow } from "../../shared/ui/primitives";
import { examPriority } from "./calculateExamPriority";

export function ExamPriority({ date, plan, dailyPlan, onOpenPlan }: { date: string; plan: StudyPlan; dailyPlan: DailyPlan; onOpenPlan: () => void }) {
  const preparation = plan.preparations.find((item) => item.isPrimary);
  const [planning, setPlanning] = useState<StudyPlanningSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!preparation?.id || !preparation.examDate) return;
    let cancelled = false;
    setPlanning(null);
    setError(null);
    getStudyPlanning({ preparationId: preparation.id }).then((result) => { if (!cancelled) setPlanning(result); })
      .catch((failure: unknown) => { if (!cancelled) setError(getDesktopErrorMessage(failure)); });
    return () => { cancelled = true; };
  }, [preparation?.id, preparation?.examDate, retry]);
  if (!preparation?.examDate) return null;
  if (error) return <p className="rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger" role="alert">Não foi possível consultar a disponibilidade: {error} <button className={buttonSecondaryClass} type="button" onClick={() => setRetry((value) => value + 1)}>Tentar novamente</button></p>;
  if (!planning || planning.preparationId !== preparation.id) return null;
  const suggestion = examPriority(date, preparation, plan.subjects, planning, dailyPlan);
  if (!suggestion) return null;
  return <section className="grid gap-3 rounded-2xl border border-line bg-card p-5" aria-labelledby="exam-priority-title">
    <div><Eyebrow>Reta final · sugestão</Eyebrow><h2 id="exam-priority-title" className="mt-1 font-heading text-lg font-bold text-ink">Considere o peso da prova</h2></div>
    <p className="text-sm text-ink">{suggestion.daysRemaining === 0 ? "A prova está marcada para hoje." : `Faltam ${suggestion.daysRemaining} dias para a data cadastrada.`} <strong>{suggestion.subject.name}</strong> tem o maior peso cadastrado ({suggestion.subject.examWeight}).</p>
    <p className="text-xs text-muted">{preparation.referenceDocumentStatus === "current" ? "O documento foi marcado por você como edital vigente." : "Os pesos são de referência: o edital vigente não foi confirmado."} Em caso de empate, usamos a ordem no plano; não avaliamos dificuldade ou importância real.</p>
    <p className="text-xs text-muted">{suggestion.availableMinutes === null ? "A disponibilidade ainda não foi salva no Plano." : suggestion.isRest ? "Hoje está marcado como descanso; não sugerimos adicionar estudo." : `Disponibilidade restante estimada: ${suggestion.availableMinutes} min, descontados ${suggestion.plannedMinutes} min das tarefas não puladas de hoje.`}</p>
    <p className="text-xs text-muted">Confira seu plano e escolha se faz sentido ajustar prioridades. Nenhuma alteração será feita automaticamente.</p>
    <button type="button" className={`${buttonSecondaryClass} justify-self-start`} onClick={onOpenPlan}>Revisar plano</button>
  </section>;
}
