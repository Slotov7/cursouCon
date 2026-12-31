import { useState } from "react";
import { dateKeyForTimezone } from "../../shared/date";
import { completeStudyReview, getDesktopErrorMessage, rescheduleStudyReview } from "../../shared/api";
import type { StudyReviewSummary } from "../../shared/desktop/contracts";
import { buttonPrimaryClass, buttonQuietClass, buttonSecondaryClass, Eyebrow, fieldClass, inputClass } from "../../shared/ui/primitives";

type ReviewQueueProps = {
  reviews: StudyReviewSummary[];
  onDataChanged: () => void;
  timezone: string;
};

export function ReviewQueue({ reviews, onDataChanged, timezone }: ReviewQueueProps) {
  const [pendingReviewId, setPendingReviewId] = useState<string | null>(null);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overdue" | "today" | "scheduled" | "completed" | null>(null);
  const [completedSessionReviews, setCompletedSessionReviews] = useState<StudyReviewSummary[]>([]);
  const todayKey = dateKeyForTimezone(timezone);
  const pendingReviews = reviews.filter((review) => review.status !== "completed");
  const backendCompleted = reviews.filter((review) => review.status === "completed");
  const mergedCompleted = [
    ...backendCompleted,
    ...completedSessionReviews.filter((localItem) => !backendCompleted.some((b) => b.id === localItem.id)),
  ];
  const overdueReviews = pendingReviews.filter((review) => review.dueDate < todayKey);
  const todayReviews = pendingReviews.filter((review) => review.dueDate === todayKey);
  const scheduledReviews = pendingReviews.filter((review) => review.dueDate > todayKey);
  const effectiveTab: "overdue" | "today" | "scheduled" | "completed" =
    activeTab ??
    (overdueReviews.length > 0
      ? "overdue"
      : todayReviews.length > 0
        ? "today"
        : scheduledReviews.length > 0
          ? "scheduled"
          : "completed");
  const tabReviews =
    effectiveTab === "overdue"
      ? overdueReviews
      : effectiveTab === "today"
        ? todayReviews
        : effectiveTab === "scheduled"
          ? scheduledReviews
          : mergedCompleted;
  const isEmpty = pendingReviews.length === 0 && mergedCompleted.length === 0;

  const handleComplete = async (review: StudyReviewSummary) => {
    setPendingReviewId(review.id);
    setError(null);
    setMessage(null);
    try {
      const result = await completeStudyReview({ reviewId: review.id });
      const xpGranted = typeof result === "object" && result !== null && "xpGranted" in result
        ? Number((result as { xpGranted?: number }).xpGranted ?? 0)
        : 0;
      setCompletedSessionReviews((previous) => [
        { ...review, status: "completed", completedAt: new Date().toISOString() },
        ...previous.filter((item) => item.id !== review.id),
      ]);
      setMessage(
        xpGranted > 0
          ? `Revisão de ${review.subjectName} concluída. +${xpGranted} XP.`
          : `Revisão de ${review.subjectName} concluída.`,
      );
      onDataChanged();
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingReviewId(null);
    }
  };

  const handleReschedule = async (review: StudyReviewSummary) => {
    if (!dueDate) {
      setError("Escolha a nova data da revisão.");
      return;
    }
    setPendingReviewId(review.id);
    setError(null);
    setMessage(null);
    try {
      await rescheduleStudyReview({ reviewId: review.id, dueDate });
      setMessage(`Revisão de ${review.subjectName} reagendada.`);
      setEditingReviewId(null);
      onDataChanged();
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingReviewId(null);
    }
  };

  return (
    <section
      className={isEmpty
        ? "rounded-xl border border-line bg-card px-4 py-3"
        : "glass-card grid gap-4 rounded-2xl p-5 shadow-xs lg:p-6"}
      aria-labelledby="review-queue-title"
    >
      {isEmpty ? (
        <div className="flex flex-wrap items-center gap-x-2 text-xs">
          <h3 id="review-queue-title" className="font-semibold text-ink">Para revisar hoje</h3>
          <span className="text-muted">
            · 0 pendentes · Nenhuma revisão vencida. Ao concluir uma sessão vinculada a um assunto, você pode agendar a próxima.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <Eyebrow>Revisões de conteúdo</Eyebrow>
            <h3 id="review-queue-title" className="mt-1 font-heading text-lg font-bold text-ink">
              Fila de revisões
            </h3>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-paper p-1 text-xs" role="tablist" aria-label="Status das revisões">
            {(
              [
                { id: "overdue", label: `Vencidas (${overdueReviews.length})` },
                { id: "today", label: `Hoje (${todayReviews.length})` },
                { id: "scheduled", label: `Programadas (${scheduledReviews.length})` },
                { id: "completed", label: `Concluídas (${mergedCompleted.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                id={`review-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={effectiveTab === tab.id}
                aria-controls="review-queue-panel"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  effectiveTab === tab.id
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">{error}</p>}
      {message && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300" role="status">{message}</p>}

      {!isEmpty && (
        <div id="review-queue-panel" role="tabpanel" aria-labelledby={`review-tab-${effectiveTab}`}>
          {tabReviews.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line bg-paper/50 p-4 text-center text-xs text-muted">
              Nenhuma revisão nesta aba.
            </p>
          ) : (
            <ul className="grid gap-2">
          {tabReviews.map((review) => {
            const isOverdue = review.dueDate < todayKey;
            const isDoneTab = effectiveTab === "completed";
            const isEditing = editingReviewId === review.id;
            const isPending = pendingReviewId === review.id;

            return (
              <li key={review.id} className="grid gap-2.5 rounded-xl border border-line bg-paper/70 px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isDoneTab ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : isOverdue ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-blue-500/10 text-blue-700 dark:text-blue-300"}`}>
                    {isDoneTab ? "Concluída" : isOverdue ? "Vencida" : review.dueDate === todayKey ? "Hoje" : "Programada"}
                  </span>
                  <h4 className="truncate text-sm font-bold text-ink">{review.subjectName}</h4>
                  <span className="text-[11px] text-muted">· {formatDate(review.dueDate)}</span>
                </div>
                {!isDoneTab && (
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`} onClick={() => void handleComplete(review)} disabled={isPending}>
                    {isPending ? "Salvando..." : "Revisar ✓"}
                  </button>
                  <button
                    type="button"
                    className={`${buttonSecondaryClass} min-h-8 px-2.5 py-1 text-xs`}
                    onClick={() => {
                      setEditingReviewId(isEditing ? null : review.id);
                      setDueDate(review.dueDate);
                      setError(null);
                    }}
                    disabled={isPending}
                    aria-expanded={isEditing}
                  >
                    Reagendar
                  </button>
                </div>
                )}
                {isEditing && (
                  <div className="grid w-full gap-2 border-t border-line pt-3 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
                    <label className={fieldClass}>
                      Nova data da revisão
                      <input className={inputClass} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} disabled={isPending} />
                    </label>
                    <button type="button" className={`${buttonPrimaryClass} min-h-9 px-3 text-xs`} onClick={() => void handleReschedule(review)} disabled={isPending}>
                      Salvar data
                    </button>
                    <button type="button" className={`${buttonQuietClass} min-h-9 px-3 text-xs`} onClick={() => setEditingReviewId(null)} disabled={isPending}>
                      Cancelar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function formatDate(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`);
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}
