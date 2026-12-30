import { useEffect, useRef, useState } from "react";
import { createFlashcard, deleteFlashcard, getDesktopErrorMessage, getFlashcards, reviewFlashcard, updateFlashcard } from "../../shared/desktop/commands";
import type { FlashcardSummary, StudyPlan } from "../../shared/desktop/contracts";
import { dateKeyForTimezone } from "../../shared/date";
import { buttonPrimaryClass, buttonQuietClass, buttonSecondaryClass, Eyebrow, fieldClass, inputClass, selectClass, textareaClass } from "../../shared/ui/primitives";

type Rating = "again" | "hard" | "good" | "easy";
const LEGACY_KEY = "cursoucon.flashcards.v1";

type LegacyCard = { front: string; back: string; schedule?: { intervalDays: number; ease: number; repetitions: number; dueDate: string } };

function legacyCards(): LegacyCard[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LegacyCard =>
      typeof item === "object" && item !== null &&
      item.id !== "local-demo" &&
      typeof item.front === "string" && item.front.trim().length > 0 &&
      typeof item.back === "string" && item.back.trim().length > 0)
      .map((item) => ({ front: item.front, back: item.back, schedule: item.schedule }));
  } catch { return []; }
}

export function FlashcardsView({ plan, timezone }: { plan: StudyPlan | null; timezone: string }) {
  const [cards, setCards] = useState<FlashcardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"review" | "all">("review");
  const [cardSearch, setCardSearch] = useState("");
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [editSubjectId, setEditSubjectId] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [showBack, setShowBack] = useState(false);
  const [legacyCount, setLegacyCount] = useState(() => legacyCards().length);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const operationId = useRef<{ cardId: string; rating: Rating; id: string } | null>(null);
  const loadVersionRef = useRef(0);
  const today = dateKeyForTimezone(timezone);

  const load = async (nextOffset = 0) => {
    const version = ++loadVersionRef.current;
    setLoading(true);
    try {
      const result = await getFlashcards(today, nextOffset);
      if (loadVersionRef.current !== version) return;
      setCards((previous) => nextOffset === 0 ? result : [...previous, ...result]);
      setOffset(nextOffset);
      setHasMore(result.length === 100);
      setError(null);
    } catch (failure: unknown) {
      if (loadVersionRef.current !== version) return;
      setError(getDesktopErrorMessage(failure));
    } finally {
      if (loadVersionRef.current === version) setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [today]);

  const due = cards.find((card) => card.dueDate <= today);
  const dueCount = cards.filter((card) => card.dueDate <= today).length;
  const dueSubjectName = due?.subjectId
    ? plan?.subjects.find((subject) => subject.id === due.subjectId)?.name ?? null
    : null;

  useEffect(() => {
    if (!due || busy || isCreateFormOpen || viewMode !== "review" || editingCardId !== null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!showBack && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        setShowBack(true);
        return;
      }
      if (showBack) {
        const ratings: Record<string, Rating> = {
          "1": "again",
          "2": "hard",
          "3": "good",
          "4": "easy",
        };
        const chosen = ratings[event.key];
        if (chosen) {
          event.preventDefault();
          void rate(chosen);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, due, editingCardId, isCreateFormOpen, showBack, today, viewMode]);

  const create = async (keepOpen = false) => {
    if (!front.trim() || !back.trim() || busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await createFlashcard({ front: front.trim(), back: back.trim(), subjectId: subjectId || null, today });
      setFront(""); setBack("");
      if (!keepOpen) {
        setSubjectId("");
        setIsCreateFormOpen(false);
      }
      setMessage("Cartão salvo em Cartões de revisão. Ele aparecerá na fila de revisão quando estiver na hora.");
      await load();
    } catch (failure: unknown) { setError(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const rate = async (rating: Rating) => {
    if (!due || busy) return;
    setBusy(true); setError(null);
    if (
      !operationId.current ||
      operationId.current.cardId !== due.id ||
      operationId.current.rating !== rating
    ) {
      operationId.current = { cardId: due.id, rating, id: crypto.randomUUID() };
    }
    try {
      await reviewFlashcard({ id: due.id, rating, today, operationId: operationId.current.id });
      operationId.current = null;
      setShowBack(false);
      setMessage("Avaliação salva no histórico de Cartões de revisão.");
      await load();
    } catch (failure: unknown) { setError(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const importLegacy = async () => {
    if (busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const pending = legacyCards();
      for (let i = 0; i < pending.length; i += 1) {
        const old = pending[i];
        const schedule = old.schedule;
        const validSchedule = schedule && Number.isInteger(schedule.intervalDays) &&
          Number.isFinite(schedule.ease) && Number.isInteger(schedule.repetitions) &&
          typeof schedule.dueDate === "string";
        await createFlashcard({ front: old.front, back: old.back, subjectId: null, today,
          legacySchedule: validSchedule ? { ...schedule, ease: Math.round(schedule.ease * 100) } : undefined });
        // Keep remaining data if the import is interrupted; do not auto-import into another space.
        localStorage.setItem(LEGACY_KEY, JSON.stringify(pending.slice(i + 1)));
        setLegacyCount(pending.length - i - 1);
      }
      setMessage("Cartões importados e salvos em Cartões de revisão.");
      await load();
    } catch (failure: unknown) { setError(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const startEditCard = (card: FlashcardSummary) => {
    setEditingCardId(card.id);
    setEditFront(card.front);
    setEditBack(card.back);
    setEditSubjectId(card.subjectId ?? "");
    setConfirmingDeleteId(null);
    setError(null);
    setMessage(null);
  };

  const saveEditCard = async () => {
    if (!editingCardId || busy || !editFront.trim() || !editBack.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateFlashcard({
        id: editingCardId,
        front: editFront,
        back: editBack,
        subjectId: editSubjectId || null,
      });
      setCards((current) => current.map((card) => (card.id === updated.id ? updated : card)));
      setEditingCardId(null);
      setMessage("Cartão atualizado.");
    } catch (failure: unknown) {
      setError(getDesktopErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const removeCard = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteFlashcard(id);
      setCards((current) => {
        const next = current.filter((card) => card.id !== id);
        if (next.length === 0) setViewMode("review");
        return next;
      });
      if (due?.id === id) setShowBack(false);
      if (editingCardId === id) setEditingCardId(null);
      setConfirmingDeleteId(null);
      setMessage("Cartão excluído.");
    } catch (failure: unknown) {
      setError(getDesktopErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return <div className="grid gap-6">
    <section className="glass-hero rounded-3xl p-6 text-white lg:p-8">
      <Eyebrow light>Revisão de hoje</Eyebrow>
      <h2 className="mt-2 font-heading text-3xl font-bold">Cartões de revisão</h2>
      <p className="mt-2 text-sm text-white/75">
        {loading ? "Carregando seus cartões..." : dueCount > 0
          ? `${dueCount} cartão(ões) para revisar nesta lista.`
          : hasMore
            ? "Nenhuma revisão pendente nesta lista. Carregue mais cartões para conferir o restante."
            : cards.length === 0
              ? "Você ainda não tem cartões. Crie um para começar a revisar."
              : "Você está em dia. Nenhuma revisão pendente agora."}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={buttonPrimaryClass} onClick={() => setIsCreateFormOpen((open) => !open)}>
          {isCreateFormOpen ? "Cancelar criação" : "+ Criar cartão"}
        </button>
        {cards.length > 0 && (
          <div className="inline-flex rounded-xl border border-white/15 bg-white/10 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("review")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${viewMode === "review" ? "bg-white text-slate-900" : "text-white/80 hover:text-white"}`}
            >
              Revisar ({dueCount})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${viewMode === "all" ? "bg-white text-slate-900" : "text-white/80 hover:text-white"}`}
            >
              Todos os cartões ({cards.length})
            </button>
          </div>
        )}
      </div>
    </section>
    {error && <p className="rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger" role="alert">{error} <button type="button" onClick={() => void load()} className={buttonSecondaryClass}>Tentar novamente</button></p>}
    {message && <p className="text-sm text-forest-ink" role="status">{message}</p>}
    {legacyCount > 0 && <section className="rounded-xl border border-line bg-card p-4 text-sm text-ink">
      <p>{legacyCount} cartão(ões) da versão anterior foram encontrados neste dispositivo. Eles não estavam associados a um espaço: confirme que este é o espaço correto antes de importar.</p>
      <button type="button" className={`${buttonSecondaryClass} mt-3`} onClick={() => void importLegacy()} disabled={busy}>Importar cartões antigos para este espaço</button>
    </section>}
    {isCreateFormOpen && <section className="grid gap-3 rounded-2xl border border-line bg-card p-5" aria-labelledby="new-flashcard-title">
      <h3 id="new-flashcard-title" className="font-heading text-lg font-bold text-ink">Criar cartão</h3>
      <p className="text-xs leading-relaxed text-muted">Escreva uma pergunta na frente e a resposta no verso.</p>
      <label className={fieldClass}>Pergunta (frente) <textarea className={textareaClass} maxLength={5000} value={front} onChange={(event) => setFront(event.target.value)} /></label>
      <label className={fieldClass}>Resposta (verso) <textarea className={textareaClass} maxLength={10000} value={back} onChange={(event) => setBack(event.target.value)} /></label>
      <label className={fieldClass}>Assunto (opcional)
        <select className={selectClass} value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
          <option value="">Sem assunto</option>
          {plan?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonPrimaryClass} onClick={() => void create(false)} disabled={busy || !front.trim() || !back.trim()}>{busy ? "Salvando..." : "Salvar cartão"}</button>
        <button type="button" className={buttonSecondaryClass} onClick={() => void create(true)} disabled={busy || !front.trim() || !back.trim()}>Salvar e criar outro</button>
      </div>
    </section>}
    {loading && cards.length === 0 ? null : viewMode === "all" ? (
      <section className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-xs" aria-label="Todos os cartões">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Eyebrow>Biblioteca de cartões</Eyebrow>
            <h3 className="mt-1 font-heading text-lg font-bold text-ink">Todos os cartões ({cards.length})</h3>
          </div>
          <input
            type="text"
            className={`${inputClass} w-full sm:w-72`}
            placeholder="Buscar na frente ou verso..."
            value={cardSearch}
            onChange={(event) => setCardSearch(event.target.value)}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {cards
            .filter((card) => {
              const q = cardSearch.trim().toLowerCase();
              if (!q) return true;
              return card.front.toLowerCase().includes(q) || card.back.toLowerCase().includes(q);
            })
            .map((card) => {
              const subjectName = card.subjectId
                ? plan?.subjects.find((subject) => subject.id === card.subjectId)?.name ?? null
                : null;
              const isDue = card.dueDate <= today;
              return (
                <article key={card.id} className="grid gap-2.5 rounded-xl border border-line bg-paper/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="rounded-full border border-line bg-card px-2 py-0.5 font-medium text-muted">
                      {subjectName ?? "Sem assunto"}
                    </span>
                    <span className={`font-semibold ${isDue ? "text-amber-600" : "text-muted"}`}>
                      {isDue ? "Vencido hoje" : `Próxima revisão: ${card.dueDate}`}
                    </span>
                  </div>
                  {editingCardId === card.id ? (
                    <div className="grid gap-2.5 border-t border-line pt-2.5">
                      <label className={fieldClass}>
                        Frente
                        <textarea className={textareaClass} rows={3} maxLength={5000} value={editFront} onChange={(event) => setEditFront(event.target.value)} disabled={busy} />
                      </label>
                      <label className={fieldClass}>
                        Verso
                        <textarea className={textareaClass} rows={3} maxLength={10000} value={editBack} onChange={(event) => setEditBack(event.target.value)} disabled={busy} />
                      </label>
                      <label className={fieldClass}>
                        Assunto (opcional)
                        <select className={selectClass} value={editSubjectId} onChange={(event) => setEditSubjectId(event.target.value)} disabled={busy}>
                          <option value="">Sem assunto</option>
                          {plan?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                        </select>
                      </label>
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`} onClick={() => setEditingCardId(null)} disabled={busy}>Cancelar</button>
                        <button type="button" className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`} onClick={() => void saveEditCard()} disabled={busy || !editFront.trim() || !editBack.trim()}>
                          {busy ? "Salvando..." : "Salvar alterações"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-ink line-clamp-3 whitespace-pre-wrap">{card.front}</p>
                      <details className="text-xs text-muted">
                        <summary className="cursor-pointer font-semibold text-blue-600">Ver resposta</summary>
                        <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink">{card.back}</p>
                      </details>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                        <button type="button" className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`} onClick={() => startEditCard(card)} disabled={busy}>
                          Editar
                        </button>
                        {confirmingDeleteId === card.id ? (
                          <div className="flex items-center gap-1.5 text-xs" role="alert">
                            <span className="font-semibold text-danger">Excluir?</span>
                            <button type="button" className={`${buttonPrimaryClass} min-h-7 bg-red-600 hover:bg-red-500 px-2 py-0.5 text-[11px]`} onClick={() => void removeCard(card.id)} disabled={busy}>
                              Confirmar
                            </button>
                            <button type="button" className={`${buttonQuietClass} min-h-7 px-2 py-0.5 text-[11px]`} onClick={() => setConfirmingDeleteId(null)} disabled={busy}>
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button type="button" className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs text-danger hover:bg-danger-soft`} onClick={() => setConfirmingDeleteId(card.id)} disabled={busy}>
                            Excluir
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </article>
              );
            })}
        </div>
      </section>
    ) : due ?
      <section className="mx-auto grid w-full max-w-2xl gap-5 rounded-2xl border border-line bg-card p-6 text-center shadow-xs" aria-label="Cartão de revisão">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${showBack ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-blue-500/15 text-blue-700 dark:text-blue-300"}`}>
              {showBack ? "Verso · Resposta" : "Frente · Pergunta"}
            </span>
            {dueSubjectName && (
              <span className="rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-muted">
                {dueSubjectName}
              </span>
            )}
          </div>
          <span className="font-mono text-[11px] font-semibold text-muted">
            {dueCount} {dueCount === 1 ? "restante" : "restantes"}
          </span>
        </div>
        <button
          type="button"
          className="grid min-h-48 place-items-center rounded-2xl border border-line bg-paper p-8 text-left text-ink whitespace-pre-wrap break-words leading-relaxed"
          onClick={() => setShowBack((visible) => !visible)}
        >
          <span className="w-full">{showBack ? due.back : due.front}</span>
        </button>
        {!showBack ? (
          <div className="grid justify-items-center gap-2">
            <button type="button" className={buttonPrimaryClass} onClick={() => setShowBack(true)}>Mostrar resposta</button>
            <span className="text-[11px] text-muted">Atalho: Espaço ou Enter</span>
          </div>
        ) :
          <div className="grid gap-2 sm:grid-cols-4">
            <p className="text-xs leading-relaxed text-muted sm:col-span-4">Escolha como foi lembrar (atalhos 1 a 4). Isso define quando o cartão volta para revisão.</p>
            {(
              [
                { rating: "again", label: "Novamente", hint: "rever hoje" },
                { rating: "hard", label: "Difícil", hint: "intervalo curto" },
                { rating: "good", label: "Bom", hint: "intervalo normal" },
                { rating: "easy", label: "Fácil", hint: "intervalo maior" },
              ] as const
            ).map((item, index) => (
              <button
                key={item.rating}
                type="button"
                className={`${buttonSecondaryClass} flex flex-col items-center py-2`}
                disabled={busy}
                onClick={() => void rate(item.rating)}
              >
                <span>{`${index + 1} · ${item.label}`}</span>
                <span className="text-[10px] font-normal text-muted">{item.hint}</span>
              </button>
            ))}
          </div>}
      </section> : cards.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-5 text-sm text-muted">
          <span>Nenhuma revisão pendente agora. Você está em dia com seus {cards.length} cartão(ões).</span>
          <button type="button" className={buttonSecondaryClass} onClick={() => setViewMode("all")}>
            Ver todos os cartões
          </button>
        </div>
      ) : null}
    {hasMore && <button type="button" className={buttonSecondaryClass} disabled={loading || busy} onClick={() => void load(offset + 100)}>Carregar mais cartões</button>}
  </div>;
}
