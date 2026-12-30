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
  if (error) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-3.5" aria-labelledby="recommendation-title">
        <p id="recommendation-title" className="text-xs text-danger" role="alert">Não foi possível calcular a sugestão de prática: {error}</p>
        <button type="button" className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`} onClick={() => setRetry((value) => value + 1)}>Tentar novamente</button>
      </section>
    );
  }
  if (!recommendation) return null;

  const accuracy = Math.round((recommendation.firstAttemptCorrect / recommendation.firstAttemptGraded) * 100);
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 px-5 py-3.5" aria-labelledby="recommendation-title">
      <div className="min-w-0">
        <Eyebrow>Ponto fraco para praticar</Eyebrow>
        <p id="recommendation-title" className="mt-1 text-sm text-ink">
          <strong>{recommendation.subjectName}</strong>: {accuracy}% de acerto ({recommendation.firstAttemptCorrect}/{recommendation.firstAttemptGraded} primeiras tentativas).
        </p>
      </div>
      <button type="button" className={`${buttonSecondaryClass} shrink-0 px-3 py-1.5 text-xs`} onClick={() => onOpenSubject(recommendation.subjectId)}>
        Praticar agora →
      </button>
    </section>
  );
}
