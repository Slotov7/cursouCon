import { useEffect, useState } from "react";
import { getDesktopErrorMessage, getFlashcards, getNotebooks } from "../../shared/desktop/commands";
import { ERROR_NOTEBOOK_ID } from "../../shared/desktop/contracts";
import { buttonSecondaryClass, Eyebrow } from "../../shared/ui/primitives";

type ReviewCounts = { cards: number; moreCards: boolean; errors: number };

export function StudyReviewHub({ date, reviewCount, onOpenCards, onOpenQuestions }: {
  date: string;
  reviewCount: number;
  onOpenCards: () => void;
  onOpenQuestions: () => void;
}) {
  const [counts, setCounts] = useState<ReviewCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setCounts(null);
    setError(null);
    Promise.all([getFlashcards(date), getNotebooks()]).then(([cards, notebooks]) => {
      if (cancelled) return;
      const due = cards.filter((card) => card.dueDate <= date).length;
      setCounts({ cards: due, moreCards: due === 100, errors: notebooks.find((notebook) => notebook.id === ERROR_NOTEBOOK_ID)?.questionCount ?? 0 });
    }).catch((failure: unknown) => {
      if (!cancelled) setError(getDesktopErrorMessage(failure));
    });
    return () => { cancelled = true; };
  }, [date, retry]);

  return <section className="grid gap-3 rounded-2xl border border-line bg-card p-5" aria-labelledby="review-hub-title">
    <div><Eyebrow>Organize sua revisão</Eyebrow><h2 id="review-hub-title" className="mt-1 font-heading text-lg font-bold text-ink">Escolha o que revisar</h2></div>
    <p className="text-sm text-muted">{reviewCount} {reviewCount === 1 ? "revisão de assunto pendente" : "revisões de assunto pendentes"} na fila abaixo.</p>
    {error ? <p className="text-sm text-danger" role="alert">Não foi possível carregar cartões e caderno: {error} <button type="button" className={buttonSecondaryClass} onClick={() => setRetry((value) => value + 1)}>Tentar novamente</button></p> : counts ? <div className="flex flex-wrap gap-3">
      <button type="button" className={buttonSecondaryClass} onClick={onOpenCards}>Cartões para hoje: {counts.moreCards ? "100 ou mais" : counts.cards}</button>
      <button type="button" className={buttonSecondaryClass} onClick={onOpenQuestions}>Caderno de Erros: {counts.errors} questões</button>
    </div> : <p className="text-sm text-muted">Carregando cartões e caderno...</p>}
    <p className="text-xs text-muted">O caderno reúne questões guardadas, não necessariamente revisões vencidas. Escolha uma quantidade que caiba no seu tempo.</p>
  </section>;
}
