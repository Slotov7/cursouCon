import { useEffect, useState } from "react";
import { getDesktopErrorMessage, getQuestionPerformance } from "../../shared/desktop/commands";
import type { StudyPlan, SubjectQuestionPerformance } from "../../shared/desktop/contracts";
import { buttonSecondaryClass, Eyebrow } from "../../shared/ui/primitives";
import { recommendQuestionSubject } from "./recommendQuestionSubject";

export function StudyRecommendation({ date, plan, onOpenSubject }: {
  date: string;
  plan: StudyPlan;
  onOpenSubject: (subjectId: string) => void;
}) {
  const [subjects, setSubjects] = useState<SubjectQuestionPerformance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const primary = plan.preparations.find((preparation) => preparation.isPrimary);
  const eligibleIds = new Set(plan.subjects.filter((subject) => subject.preparationId === primary?.id).map((subject) => subject.id));
  const recommendation = subjects ? recommendQuestionSubject(subjects, eligibleIds) : null;

  useEffect(() => {
    let cancelled = false;
    setSubjects(null);
    setError(null);
    getQuestionPerformance(date).then((performance) => {
      if (!cancelled) setSubjects(performance.subjects);
    }).catch((failure: unknown) => {
      if (!cancelled) setError(getDesktopErrorMessage(failure));
    });
    return () => { cancelled = true; };
  }, [date, retry]);

  if (!primary) return null;
  return <section className="grid gap-3 rounded-2xl border border-line bg-card p-5" aria-labelledby="recommendation-title">
    <div><Eyebrow>Sugestão opcional</Eyebrow><h2 id="recommendation-title" className="mt-1 font-heading text-lg font-bold text-ink">Onde praticar</h2></div>
    {error ? <p className="text-sm text-danger" role="alert">Não foi possível calcular a sugestão: {error} <button type="button" className={buttonSecondaryClass} onClick={() => setRetry((value) => value + 1)}>Tentar novamente</button></p>
      : !subjects ? <p className="text-sm text-muted">Consultando seu histórico...</p>
      : recommendation ? <>
        <p className="text-sm text-ink">Pratique <strong>{recommendation.subjectName}</strong>: {recommendation.firstAttemptCorrect} acertos em {recommendation.firstAttemptGraded} primeiras tentativas corrigidas ({Math.round(recommendation.firstAttemptCorrect / recommendation.firstAttemptGraded * 100)}%).</p>
        <p className="text-xs text-muted">Entre os assuntos da preparação principal, escolhemos a menor taxa abaixo de 70%, com pelo menos 10 primeiras tentativas. São resultados originais acumulados até {date}, em UTC; questões anuladas e lotes externos ficam de fora. A sugestão não altera seu plano.</p>
        <button type="button" className={`${buttonSecondaryClass} justify-self-start`} onClick={() => onOpenSubject(recommendation.subjectId)}>Abrir questões deste assunto</button>
      </> : <p className="text-sm text-muted">Ainda não há assunto da preparação principal com pelo menos 10 primeiras tentativas e menos de 70% de acertos. Continue praticando para formar uma amostra.</p>}
  </section>;
}
