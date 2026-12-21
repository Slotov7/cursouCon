import { useEffect, useRef, useState } from "react";
import { createFlashcard, getDesktopErrorMessage, getFlashcards, reviewFlashcard } from "../../shared/desktop/commands";
import type { FlashcardSummary, StudyPlan } from "../../shared/desktop/contracts";
import { dateKeyForTimezone } from "../../shared/date";
import { buttonPrimaryClass, buttonSecondaryClass, Eyebrow, fieldClass, selectClass, textareaClass } from "../../shared/ui/primitives";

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
    if (!due || busy || isCreateFormOpen) return;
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
  }, [busy, due, isCreateFormOpen, showBack, today]);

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
      <button type="button" className={`${buttonPrimaryClass} mt-4`} onClick={() => setIsCreateFormOpen((open) => !open)}>
        {isCreateFormOpen ? "Cancelar criação" : "+ Criar cartão"}
      </button>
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
    {loading && cards.length === 0 ? null : due ?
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
            {(["again", "hard", "good", "easy"] as const).map((rating, index) =>
            <button key={rating} type="button" className={buttonSecondaryClass} disabled={busy} onClick={() => void rate(rating)}>{`${index + 1} · ${["Novamente", "Difícil", "Bom", "Fácil"][index]}`}</button>)}</div>}
      </section> : cards.length > 0 ? <p className="rounded-xl border border-line bg-card p-5 text-sm text-muted">Nenhuma revisão pendente agora.</p> : null}
    {hasMore && <button type="button" className={buttonSecondaryClass} disabled={loading || busy} onClick={() => void load(offset + 100)}>Carregar mais cartões</button>}
  </div>;
}
