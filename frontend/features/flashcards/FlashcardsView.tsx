import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { FiCode, FiCopy, FiDownload, FiPlus, FiUpload, FiX } from "react-icons/fi";
import { toast } from "sonner";
import { createFlashcard, deleteFlashcard, getDesktopErrorMessage, getFlashcards, reviewFlashcard, updateFlashcard } from "../../shared/api";
import type { FlashcardSummary, StudyPlan } from "../../shared/desktop/contracts";
import { dateKeyForTimezone } from "../../shared/date";
import { buttonPrimaryClass, buttonQuietClass, buttonSecondaryClass, Eyebrow, fieldClass, inputClass, selectClass, textareaClass } from "../../shared/ui/primitives";
import {
  buildFlashcardsAiPrompt,
  EXAMPLE_FLASHCARDS_JSON,
  parseFlashcardsJson,
  type FlashcardJsonParseResult,
} from "./flashcardJsonImport";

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
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [isImportFormOpen, setIsImportFormOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");
  const [importFallbackSubjectId, setImportFallbackSubjectId] = useState("");
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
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
    if (!due || busy || isCreateFormOpen || isImportFormOpen || viewMode !== "review" || editingCardId !== null) return;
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
  }, [busy, due, editingCardId, isCreateFormOpen, isImportFormOpen, showBack, today, viewMode]);

  const subjectByNormalizedName = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const subject of plan?.subjects ?? []) {
      const key = subject.name.trim().toLocaleLowerCase("pt-BR");
      if (!map.has(key)) map.set(key, { id: subject.id, name: subject.name });
    }
    return map;
  }, [plan?.subjects]);

  const importPreview = useMemo<{ data: FlashcardJsonParseResult | null; error: string | null }>(() => {
    if (!importJsonText.trim()) return { data: null, error: null };
    try {
      return { data: parseFlashcardsJson(importJsonText), error: null };
    } catch (failure: unknown) {
      return { data: null, error: getDesktopErrorMessage(failure) };
    }
  }, [importJsonText]);

  const resolveImportSubject = (subjectName: string | null): { id: string | null; label: string } => {
    if (subjectName) {
      const matched = subjectByNormalizedName.get(subjectName.trim().toLocaleLowerCase("pt-BR"));
      if (matched) return { id: matched.id, label: matched.name };
    }
    if (importFallbackSubjectId) {
      const fallback = plan?.subjects.find((item) => item.id === importFallbackSubjectId);
      if (fallback) return { id: fallback.id, label: fallback.name };
    }
    return { id: null, label: "Sem assunto" };
  };

  const handleCopyImportPrompt = async () => {
    const rootSubjects = (plan?.subjects ?? []).filter((s) => !s.parentId).map((s) => s.name);
    const allNames = rootSubjects.length > 0 ? rootSubjects : (plan?.subjects ?? []).map((s) => s.name);
    try {
      await navigator.clipboard.writeText(buildFlashcardsAiPrompt(allNames));
      toast.success("Prompt copiado. Cole na sua IA junto com seu resumo, PDF ou lei seca.");
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  const handleImportFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      setImportJsonText(text);
      toast.info(`Arquivo "${file.name}" carregado para prévia.`);
    } catch (failure: unknown) {
      toast.error(getDesktopErrorMessage(failure));
    }
  };

  const handleImportBatch = async () => {
    if (!importPreview.data || busy) return;
    const total = importPreview.data.cards.length;
    setBusy(true);
    setError(null);
    setImportProgress({ current: 0, total });
    let created = 0;
    try {
      for (const item of importPreview.data.cards) {
        const resolved = resolveImportSubject(item.subjectName);
        await createFlashcard({
          front: item.front,
          back: item.back,
          subjectId: resolved.id,
          today,
        });
        created += 1;
        setImportProgress({ current: created, total });
      }
      setImportJsonText("");
      setIsImportFormOpen(false);
      toast.success(`${created} cartão(ões) importado(s) com sucesso.`);
      await load();
    } catch (failure: unknown) {
      const detail = getDesktopErrorMessage(failure);
      toast.error(
        created > 0
          ? `${created} cartão(ões) salvos antes do erro: ${detail}`
          : detail,
      );
      if (created > 0) await load();
    } finally {
      setImportProgress(null);
      setBusy(false);
    }
  };

  const create = async (keepOpen = false) => {
    if (!front.trim() || !back.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await createFlashcard({ front: front.trim(), back: back.trim(), subjectId: subjectId || null, today });
      setFront(""); setBack("");
      if (!keepOpen) {
        setSubjectId("");
        setIsCreateFormOpen(false);
      }
      toast.success("Cartão salvo na fila de revisão.");
      await load();
    } catch (failure: unknown) { toast.error(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const formatShortBrDate = (isoDate: string): string => {
    const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return isoDate;
    return `${match[3]}/${match[2]}`;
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
      const updated = await reviewFlashcard({ id: due.id, rating, today, operationId: operationId.current.id });
      operationId.current = null;
      setShowBack(false);

      const ratingLabels: Record<Rating, string> = {
        again: "Novamente",
        hard: "Difícil",
        good: "Bom",
        easy: "Fácil",
      };
      const days = Math.max(0, updated.intervalDays);
      const nextReviewDescription =
        updated.dueDate <= today || days === 0
          ? "Voltará ainda hoje na fila de revisão."
          : days === 1
            ? `Próxima revisão amanhã (${formatShortBrDate(updated.dueDate)}).`
            : `Próxima revisão em ${days} dias (${formatShortBrDate(updated.dueDate)}).`;

      if (rating === "again") {
        toast.info(`Marcado como "${ratingLabels[rating]}"`, {
          id: "flashcard-review",
          description: nextReviewDescription,
          duration: 2600,
        });
      } else {
        toast.success(`Marcado como "${ratingLabels[rating]}"`, {
          id: "flashcard-review",
          description: nextReviewDescription,
          duration: 2600,
        });
      }
      await load();
    } catch (failure: unknown) { toast.error(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const importLegacy = async () => {
    if (busy) return;
    setBusy(true); setError(null);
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
      toast.success("Cartões antigos importados com sucesso.");
      await load();
    } catch (failure: unknown) { toast.error(getDesktopErrorMessage(failure)); }
    finally { setBusy(false); }
  };

  const startEditCard = (card: FlashcardSummary) => {
    setEditingCardId(card.id);
    setEditFront(card.front);
    setEditBack(card.back);
    setEditSubjectId(card.subjectId ?? "");
    setConfirmingDeleteId(null);
    setError(null);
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
      toast.success("Cartão atualizado.");
    } catch (failure: unknown) {
      toast.error(getDesktopErrorMessage(failure));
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
      toast.success("Cartão excluído.");
    } catch (failure: unknown) {
      toast.error(getDesktopErrorMessage(failure));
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
        <button
          type="button"
          className={`${buttonPrimaryClass} inline-flex items-center gap-1.5`}
          onClick={() => {
            setIsImportFormOpen(false);
            setIsCreateFormOpen((open) => !open);
          }}
        >
          <FiPlus className="size-4" aria-hidden="true" />
          <span>{isCreateFormOpen ? "Cancelar criação" : "Criar cartão"}</span>
        </button>
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
          onClick={() => {
            setIsCreateFormOpen(false);
            setIsImportFormOpen((open) => !open);
          }}
        >
          <FiCode className="size-4" aria-hidden="true" />
          <span>{isImportFormOpen ? "Fechar importação" : "Importar JSON (IA)"}</span>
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
    {legacyCount > 0 && <section className="rounded-xl border border-line bg-card p-4 text-sm text-ink">
      <p>{legacyCount} cartão(ões) da versão anterior foram encontrados neste dispositivo. Eles não estavam associados a um espaço: confirme que este é o espaço correto antes de importar.</p>
      <button type="button" className={`${buttonSecondaryClass} mt-3`} onClick={() => void importLegacy()} disabled={busy}>Importar cartões antigos para este espaço</button>
    </section>}
    {isImportFormOpen && (
      <section className="grid gap-4 rounded-2xl border border-blue-500/30 bg-card p-5 shadow-xs" aria-labelledby="import-flashcards-json-title">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
          <div>
            <Eyebrow>Importação em lote</Eyebrow>
            <h3 id="import-flashcards-json-title" className="mt-1 font-heading text-lg font-bold text-ink">
              Importar flashcards via JSON (IA)
            </h3>
            <p className="mt-1 text-xs text-muted">
              Copie o prompt, envie seu resumo ou PDF na sua IA e cole o JSON gerado abaixo para criar dezenas de cartões de uma vez.
            </p>
          </div>
          <button
            type="button"
            className={`${buttonQuietClass} inline-flex items-center gap-1 text-xs`}
            onClick={() => setIsImportFormOpen(false)}
          >
            <FiX className="size-3.5" aria-hidden="true" />
            <span>Fechar</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyImportPrompt()}
              className={`${buttonSecondaryClass} inline-flex min-h-8 items-center gap-1.5 px-3 py-1 text-xs`}
            >
              <FiCopy className="size-3.5" aria-hidden="true" />
              <span>Copiar prompt para IA</span>
            </button>
            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
              className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs`}
            >
              <FiUpload className="size-3.5" aria-hidden="true" />
              <span>Arquivo .json</span>
            </button>
            <button
              type="button"
              onClick={() => setImportJsonText(EXAMPLE_FLASHCARDS_JSON)}
              className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs`}
            >
              <FiCode className="size-3.5" aria-hidden="true" />
              <span>Usar exemplo</span>
            </button>
            <input
              ref={importFileInputRef}
              type="file"
              accept=".json,application/json,text/plain"
              className="sr-only"
              onChange={(event) => void handleImportFileUpload(event)}
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span>Assunto padrão:</span>
            <select
              className={`${selectClass} min-h-8 py-1 text-xs`}
              value={importFallbackSubjectId}
              onChange={(event) => setImportFallbackSubjectId(event.target.value)}
              disabled={busy}
            >
              <option value="">Sem assunto</option>
              {plan?.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.name}</option>
              ))}
            </select>
          </label>
        </div>

        <label className={fieldClass}>
          JSON dos flashcards
          <textarea
            className={`${textareaClass} min-h-40 font-mono text-xs`}
            value={importJsonText}
            onChange={(event) => setImportJsonText(event.target.value)}
            placeholder='Cole aqui o JSON gerado pela IA (ex.: { "cards": [{ "front": "...", "back": "...", "subject": "..." }] })'
            disabled={busy}
          />
        </label>

        {importPreview.error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400" role="alert">
            {importPreview.error}
          </p>
        )}

        {importPreview.data && (
          <div className="grid gap-3 rounded-xl border border-blue-500/25 bg-paper/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
              <span className="text-xs font-bold text-ink">
                Prévia: {importPreview.data.cards.length} cartão(ões) prontos
                {importPreview.data.skippedCount > 0 ? ` · ${importPreview.data.skippedCount} ignorado(s)/duplicado(s)` : ""}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImportBatch()}
                className={`${buttonPrimaryClass} inline-flex min-h-9 items-center gap-1.5 px-4 py-1.5 text-xs`}
              >
                <FiDownload className="size-3.5" aria-hidden="true" />
                <span>
                  {importProgress
                    ? `Importando ${importProgress.current}/${importProgress.total}...`
                    : `Importar ${importPreview.data.cards.length} cartão(ões)`}
                </span>
              </button>
            </div>
            <div className="grid max-h-60 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
              {importPreview.data.cards.slice(0, 30).map((item, idx) => {
                const resolved = resolveImportSubject(item.subjectName);
                return (
                  <div key={`${idx}-${item.front.slice(0, 24)}`} className="grid gap-1 rounded-lg border border-line bg-card p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-muted">#{idx + 1}</span>
                      <span className="truncate rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-medium text-muted">
                        {resolved.label}
                      </span>
                    </div>
                    <p className="line-clamp-2 font-semibold text-ink">{item.front}</p>
                    <p className="line-clamp-2 text-[11px] text-muted">{item.back}</p>
                  </div>
                );
              })}
            </div>
            {importPreview.data.cards.length > 30 && (
              <p className="text-[11px] text-muted">
                Mostrando os primeiros 30 cartões na prévia (todos os {importPreview.data.cards.length} serão importados).
              </p>
            )}
          </div>
        )}
      </section>
    )}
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
