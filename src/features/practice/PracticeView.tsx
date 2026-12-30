import { useEffect, useMemo, useRef, useState } from "react";
import {
  answerQuestion,
  createFlashcard,
  createNotebook,
  createQuestion,
  exportQuestions,
  getDesktopErrorMessage,
  getManualContests,
  getNotebookEntries,
  getNotebooks,
  getQuestionAttachmentSources,
  getQuestions,
  importQuestions,
  pickQuestionImportFile,
  previewQuestionImport,
  reviseQuestion,
  setQuestionContestRelation,
  setNotebookEntry,
} from "../../shared/desktop/commands";
import { ERROR_NOTEBOOK_ID } from "../../shared/desktop/contracts";
import { dateKeyForTimezone } from "../../shared/date";
import type {
  AnswerQuestionResult,
  CreateQuestionRequest,
  QuestionConfidence,
  ManualContestSummary,
  QuestionExportResult,
  QuestionImportPreview,
  QuestionImportResult,
  QuestionNotebookEntry,
  QuestionNotebookReason,
  QuestionSummary,
  QuestionContestRelationType,
  QuestionType,
  ReviseQuestionResult,
  NotebookAttemptStatus,
  NotebookFilter,
  NotebookSummary,
  StudyPlan,
} from "../../shared/desktop/contracts";
import { MarkdownContent } from "../../shared/ui/MarkdownContent";
import { PdfQuestionImport } from "./PdfQuestionImport";
import {
  buttonOutlineLightClass,
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  fieldClass,
  inputClass,
  selectClass,
  textareaClass,
} from "../../shared/ui/primitives";

type PracticeViewProps = {
  plan: StudyPlan | null;
  refreshKey: number;
  timezone?: string;
  openErrorNotebook?: boolean;
  initialSubjectId?: string;
  onInitialIntentConsumed?: () => void;
};

type StatusFilter = "all" | "flagged" | "unsolved" | "correct";
type HistoryFilter = "" | "unanswered" | "answered" | "first_correct" | "first_incorrect" | "last_correct" | "last_incorrect" | "repeated";
const QUESTION_PAGE_SIZE = 50;

function formatAnswerKey(key: string | null): string {
  if (!key) return "Não informado";
  if (key === "true") return "Certo";
  if (key === "false") return "Errado";
  return key;
}

const QUESTION_CONTEST_RELATION_LABELS: Record<QuestionContestRelationType, string> = {
  official_exam: "Prova oficial",
  previous_exam: "Prova anterior",
  thematic_compatibility: "Compatibilidade temática",
};

function formatQuestionContestRelation(type: QuestionContestRelationType): string {
  return QUESTION_CONTEST_RELATION_LABELS[type];
}

export function PracticeView({ plan, refreshKey, timezone = "system", openErrorNotebook = false, initialSubjectId = "", onInitialIntentConsumed }: PracticeViewProps) {
  const [questions, setQuestions] = useState<QuestionSummary[]>([]);
  const [manualContests, setManualContests] = useState<ManualContestSummary[]>([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId);
  const [typeFilter, setTypeFilter] = useState<"" | QuestionType>("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(openErrorNotebook ? "flagged" : "all");
  const [errorNotebookQuestionIds, setErrorNotebookQuestionIds] = useState<Set<string>>(() => new Set());
  const [autoAddErrors, setAutoAddErrors] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("cursoucon.practice.autoAddErrors") === "true";
    } catch {
      return false;
    }
  });

  const handleToggleAutoAddErrors = (enabled: boolean) => {
    setAutoAddErrors(enabled);
    try {
      window.localStorage.setItem("cursoucon.practice.autoAddErrors", String(enabled));
    } catch {
      // Ignore restricted storage.
    }
  };

  useEffect(() => {
    if (!initialSubjectId && !openErrorNotebook) return;
    if (initialSubjectId) {
      setSubjectFilter(initialSubjectId);
    }
    if (openErrorNotebook) {
      setActiveNotebookId(ERROR_NOTEBOOK_ID);
      setStatusFilter("flagged");
      setHistoryFilter("");
    }
    onInitialIntentConsumed?.();
  }, [initialSubjectId, openErrorNotebook, onInitialIntentConsumed]);
  const [searchQuery, setSearchQuery] = useState("");
  const [boardFilter, setBoardFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [questionStatusFilter, setQuestionStatusFilter] = useState<QuestionSummary["status"] | "">("active");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("");
  const [hasMoreQuestions, setHasMoreQuestions] = useState(false);
  const [resultsDirty, setResultsDirty] = useState(false);
  const queryVersionRef = useRef(0);

  const [notebooks, setNotebooks] = useState<NotebookSummary[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState(ERROR_NOTEBOOK_ID);
  const [notebookEntries, setNotebookEntries] = useState<QuestionNotebookEntry[]>([]);
  const [notebookPendingQuestionId, setNotebookPendingQuestionId] = useState<string | null>(null);
  const [isNotebookEditorOpen, setIsNotebookEditorOpen] = useState(false);
  const [isQuestionFiltersOpen, setIsQuestionFiltersOpen] = useState(false);
  const [notebookNameInput, setNotebookNameInput] = useState("");
  const [notebookKindInput, setNotebookKindInput] = useState<"manual" | "dynamic">("manual");
  const [dynamicAttemptStatus, setDynamicAttemptStatus] =
    useState<NotebookAttemptStatus>("incorrect");
  const [isCreatingNotebook, setIsCreatingNotebook] = useState(false);

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isPdfImportOpen, setIsPdfImportOpen] = useState(false);
  const [importFilePath, setImportFilePath] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<QuestionImportPreview | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const activeNotebook = notebooks.find((notebook) => notebook.id === activeNotebookId) ?? null;
  const activeNotebookName = activeNotebook?.name ?? "Caderno";

  const notebookQuestionIds = useMemo(
    () => new Set(notebookEntries.map((entry) => entry.questionId)),
    [notebookEntries],
  );
  const notebookEntryByQuestionId = useMemo(
    () => new Map(notebookEntries.map((entry) => [entry.questionId, entry])),
    [notebookEntries],
  );

  const isQuestionFlagged = (q: QuestionSummary) =>
    activeNotebook?.kind !== "dynamic" && notebookQuestionIds.has(q.id);

  const persistNotebookEntry = async ({
    questionId,
    included,
    reason,
    observation,
    successMessage,
  }: {
    questionId: string;
    included: boolean;
    reason: QuestionNotebookReason | null;
    observation: string | null;
    successMessage: string;
  }) => {
    setNotebookPendingQuestionId(questionId);
    setError(null);
    try {
      await setNotebookEntry({
        notebookId: activeNotebookId,
        questionId,
        included,
        reason,
        observation,
      });
      const now = new Date().toISOString();
      const hadEntry = notebookQuestionIds.has(questionId);
      setNotebooks((previous) =>
        previous.map((notebook) =>
          notebook.id !== activeNotebookId
            ? notebook
            : {
                ...notebook,
                questionCount: Math.max(
                  0,
                  notebook.questionCount + (included && !hadEntry ? 1 : !included && hadEntry ? -1 : 0),
                ),
                updatedAt: now,
              },
        ),
      );
      setNotebookEntries((previous) => {
        if (!included) {
          return previous.filter((entry) => entry.questionId !== questionId);
        }
        const current = previous.find((entry) => entry.questionId === questionId);
        const updatedEntry: QuestionNotebookEntry = {
          questionId,
          notebookId: activeNotebookId,
          reason,
          observation,
          addedAt: current?.addedAt ?? now,
          updatedAt: now,
        };
        return current
          ? previous.map((entry) => (entry.questionId === questionId ? updatedEntry : entry))
          : [updatedEntry, ...previous];
      });
      if (activeNotebookId === ERROR_NOTEBOOK_ID) {
        setErrorNotebookQuestionIds((previous) => {
          const next = new Set(previous);
          if (included) {
            next.add(questionId);
          } else {
            next.delete(questionId);
          }
          return next;
        });
      }
      setMessage(successMessage);
      if (statusFilter === "flagged") setResultsDirty(true);
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setNotebookPendingQuestionId(null);
    }
  };

  const handleToggleFlag = async (questionId: string) => {
    if (activeNotebook?.kind === "dynamic") {
      setMessage("Este caderno é dinâmico; suas questões vêm do filtro salvo.");
      return;
    }
    const currentlyIncluded = notebookQuestionIds.has(questionId);
    const currentEntry = notebookEntryByQuestionId.get(questionId);
    await persistNotebookEntry({
      questionId,
      included: !currentlyIncluded,
      reason: currentEntry?.reason ?? null,
      observation: currentEntry?.observation ?? null,
      successMessage: currentlyIncluded
        ? `Questão removida de ${activeNotebookName}.`
        : `Questão adicionada a ${activeNotebookName}.`,
    });
  };

  const handleSaveNotebookDetails = async (
    questionId: string,
    reason: QuestionNotebookReason | null,
    observation: string | null,
  ) => {
    await persistNotebookEntry({
      questionId,
      included: true,
      reason,
      observation,
      successMessage: `Anotação de ${activeNotebookName} salva.`,
    });
  };

  const handleAddToErrorNotebook = async (
    questionId: string,
    reason: QuestionNotebookReason | null = null,
  ) => {
    setNotebookPendingQuestionId(questionId);
    setError(null);
    try {
      const existingEntries = await getNotebookEntries(ERROR_NOTEBOOK_ID);
      const existing = existingEntries.find((entry) => entry.questionId === questionId);
      if (existing && reason === null) {
        setErrorNotebookQuestionIds(new Set(existingEntries.map((entry) => entry.questionId)));
        setMessage("Esta questão já está no Caderno de Erros (suas anotações foram preservadas).");
        return;
      }
      await setNotebookEntry({
        notebookId: ERROR_NOTEBOOK_ID,
        questionId,
        included: true,
        reason: reason ?? existing?.reason ?? null,
        observation: existing?.observation ?? null,
      });
      const [updatedNotebooks, updatedErrorEntries] = await Promise.all([
        getNotebooks(),
        getNotebookEntries(ERROR_NOTEBOOK_ID),
      ]);
      setNotebooks(updatedNotebooks);
      setErrorNotebookQuestionIds(new Set(updatedErrorEntries.map((entry) => entry.questionId)));
      if (activeNotebookId === ERROR_NOTEBOOK_ID) {
        setNotebookEntries(updatedErrorEntries);
      }
      setMessage(
        reason
          ? "Questão salva no Caderno de Erros com o motivo selecionado."
          : "Questão adicionada ao Caderno de Erros.",
      );
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setNotebookPendingQuestionId(null);
    }
  };

  const loadQuestions = (offset = 0) => {
    const queryVersion = ++queryVersionRef.current;
    setIsLoading(true);
    let cancelled = false;
    if (yearFilter && (!/^\d{4}$/.test(yearFilter) || Number(yearFilter) < 1900 || Number(yearFilter) > 2200)) {
      setQuestions([]);
      setHasMoreQuestions(false);
      setError("Informe um ano entre 1900 e 2200 ou deixe o campo vazio.");
      setIsLoading(false);
      return () => { cancelled = true; };
    }
    const dynamicFilter = activeNotebook?.kind === "dynamic" ? activeNotebook.filter : null;
    if ((subjectFilter && dynamicFilter?.subjectId && subjectFilter !== dynamicFilter.subjectId) ||
      (typeFilter && dynamicFilter?.questionType && typeFilter !== dynamicFilter.questionType)) {
      setQuestions([]);
      setHasMoreQuestions(false);
      setSelectedQuestionId(null);
      setIsLoading(false);
      return () => { cancelled = true; };
    }
    const dynamicHistory: HistoryFilter = dynamicFilter?.attemptStatus === "incorrect"
      ? "last_incorrect" : dynamicFilter?.attemptStatus === "correct"
        ? "last_correct" : dynamicFilter?.attemptStatus === "unanswered" ? "unanswered" : "";
    const requestedHistory: HistoryFilter = statusFilter === "unsolved" ? "unanswered"
      : statusFilter === "correct" ? "last_correct" : historyFilter || dynamicHistory;
    if (offset === 0) {
      setQuestions([]);
      setHasMoreQuestions(false);
    }
    setError(null);
    getQuestions({
      subjectId: subjectFilter || dynamicFilter?.subjectId || null,
      questionType: typeFilter || dynamicFilter?.questionType || null,
      status: questionStatusFilter || null,
      board: boardFilter.trim() || null,
      examYear: yearFilter ? Number(yearFilter) : null,
      attemptStatus: requestedHistory || null,
      notebookId: statusFilter === "flagged" && activeNotebook?.kind !== "dynamic" ? activeNotebookId : null,
      searchText: searchQuery.trim() || null,
      limit: QUESTION_PAGE_SIZE,
      offset,
    })
      .then((loadedQuestions) => {
        if (!cancelled && queryVersion === queryVersionRef.current) {
          setQuestions((previous) => offset === 0
            ? loadedQuestions
            : [...previous, ...loadedQuestions.filter((question) => !previous.some((item) => item.id === question.id))]);
          setHasMoreQuestions(loadedQuestions.length === QUESTION_PAGE_SIZE);
          if (offset === 0) setResultsDirty(false);
          setError(null);
          if (offset === 0 && loadedQuestions.length > 0) {
            setSelectedQuestionId((curr) =>
              curr && loadedQuestions.some((q) => q.id === curr) ? curr : loadedQuestions[0].id
            );
          } else if (offset === 0) {
            setSelectedQuestionId(null);
          }
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled && queryVersion === queryVersionRef.current) {
          setError(getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled && queryVersion === queryVersionRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  };

  useEffect(() => {
    return loadQuestions();
  }, [refreshKey, subjectFilter, typeFilter, questionStatusFilter, boardFilter, yearFilter,
    statusFilter, historyFilter, searchQuery, activeNotebookId, activeNotebook?.kind,
    activeNotebook?.filter?.subjectId, activeNotebook?.filter?.questionType,
    activeNotebook?.filter?.attemptStatus]);

  useEffect(() => {
    let cancelled = false;
    getNotebooks()
      .then((loadedNotebooks) => {
        if (!cancelled) {
          setNotebooks(loadedNotebooks);
          setActiveNotebookId((currentId) =>
            loadedNotebooks.some((notebook) => notebook.id === currentId)
              ? currentId
              : loadedNotebooks[0]?.id ?? ERROR_NOTEBOOK_ID,
          );
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setError(getDesktopErrorMessage(operationError));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    getManualContests()
      .then((loadedContests) => {
        if (!cancelled) setManualContests(loadedContests);
      })
      .catch((operationError: unknown) => {
        if (!cancelled) setError(getDesktopErrorMessage(operationError));
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setNotebookEntries([]);
    getNotebookEntries(activeNotebookId)
      .then((entries) => {
        if (!cancelled) {
          setNotebookEntries(entries);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setError(getDesktopErrorMessage(operationError));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey, activeNotebookId]);

  // Reavaliar apenas o histórico que pode mudar após responder sem recarregar a tela.
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const dynamicFilter = activeNotebook?.kind === "dynamic" ? activeNotebook.filter : null;
      const currentHistory = statusFilter === "unsolved" ? "unanswered"
        : statusFilter === "correct" ? "last_correct"
        : historyFilter || (dynamicFilter?.attemptStatus === "incorrect" ? "last_incorrect"
          : dynamicFilter?.attemptStatus === "correct" ? "last_correct"
          : dynamicFilter?.attemptStatus === "unanswered" ? "unanswered" : "");
      if (currentHistory === "unanswered") return q.attemptsCount === 0;
      if (currentHistory === "answered") return q.attemptsCount > 0;
      if (currentHistory === "repeated") return q.attemptsCount > 1;
      if (currentHistory === "first_correct") return q.firstAttemptResult === "correct";
      if (currentHistory === "first_incorrect") return q.firstAttemptResult === "incorrect";
      if (currentHistory === "last_correct") return q.lastAttemptResult === "correct";
      if (currentHistory === "last_incorrect") return q.lastAttemptResult === "incorrect";
      return true;
    });
  }, [questions, statusFilter, historyFilter, activeNotebook?.kind, activeNotebook?.filter?.attemptStatus]);

  const selectedQuestionIndex = filteredQuestions.findIndex((q) => q.id === selectedQuestionId);
  const hasActiveQuestionFilters = Boolean(subjectFilter || typeFilter || boardFilter || yearFilter ||
    searchQuery.trim() || historyFilter || statusFilter !== "all" || questionStatusFilter !== "active" ||
    activeNotebook?.kind === "dynamic");
  const currentIndex =
    selectedQuestionIndex >= 0 ? selectedQuestionIndex : filteredQuestions.length > 0 ? 0 : -1;
  const selectedQuestion = filteredQuestions[currentIndex] ?? null;

  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < filteredQuestions.length - 1;

  const handlePreviousQuestion = () => {
    if (hasPrevious) {
      setSelectedQuestionId(filteredQuestions[currentIndex - 1].id);
      setMessage(null);
    }
  };

  const handleNextQuestion = () => {
    if (hasNext) {
      setSelectedQuestionId(filteredQuestions[currentIndex + 1].id);
      setMessage(null);
    }
  };

  const handleQuestionCreated = (newQ: QuestionSummary) => {
    setSelectedQuestionId(newQ.id);
    setIsEditorOpen(false);
    setMessage("Questão salva em Questões e selecionada para responder.");
    loadQuestions();
  };

  const handleAnswerNext = () => {
    const nextQuestion = filteredQuestions.find((question) => (question.attemptsCount ?? 0) === 0);
    if (!nextQuestion) return;
    setSelectedQuestionId(nextQuestion.id);
    setMessage(null);
    requestAnimationFrame(() => document.getElementById("question-answer-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const handleQuestionAnswered = (res: AnswerQuestionResult) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === res.question.id ? res.question : q))
    );
    setResultsDirty(true);
    setMessage(
      res.xpGranted > 0
        ? `Tentativa registrada com sucesso! +${res.xpGranted} XP adicionados.`
        : "Tentativa registrada no histórico local."
    );
  };

  const handleQuestionRevised = (res: ReviseQuestionResult) => {
    setQuestions((previous) =>
      previous.map((question) => (question.id === res.question.id ? res.question : question)),
    );
    setResultsDirty(true);
    setMessage(
      res.revision
        ? "Revisão da questão registrada no histórico local."
        : "Questão atualizada no banco local.",
    );
  };

  const handleQuestionContestRelationChanged = (updatedQuestion: QuestionSummary) => {
    setQuestions((previous) =>
      previous.map((question) =>
        question.id === updatedQuestion.id ? updatedQuestion : question,
      ),
    );
    setMessage("Vínculo entre questão e concurso salvo em Questões.");
  };

  const handleCreateNotebook = async () => {
    const name = notebookNameInput.trim();
    if (!name) {
      setError("Informe um nome para o caderno.");
      return;
    }

    setIsCreatingNotebook(true);
    setError(null);
    try {
      const filter: NotebookFilter | null =
        notebookKindInput === "dynamic"
          ? {
              subjectId: subjectFilter || null,
              questionType: typeFilter || null,
              attemptStatus: dynamicAttemptStatus,
            }
          : null;
      const createdNotebook = await createNotebook({
        name,
        kind: notebookKindInput,
        filter,
      });
      setNotebooks((previous) => [...previous, createdNotebook]);
      setActiveNotebookId(createdNotebook.id);
      setStatusFilter("all");
      setHistoryFilter("");
      setNotebookEntries([]);
      setNotebookNameInput("");
      setNotebookKindInput("manual");
      setIsNotebookEditorOpen(false);
      setMessage(`Caderno "${createdNotebook.name}" criado.`);
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsCreatingNotebook(false);
    }
  };

  const handleStartImport = async () => {
    setError(null);
    setMessage(null);
    try {
      const picked = await pickQuestionImportFile();
      if (!picked) return; // User cancelled
      setImportFilePath(picked);
      const preview = await previewQuestionImport(picked);
      setImportPreview(preview);
      setIsImportModalOpen(true);
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    }
  };

  const handleConfirmImport = async () => {
    if (!importFilePath || !importPreview) return;
    setIsImporting(true);
    setError(null);
    try {
      const res: QuestionImportResult = await importQuestions(
        importFilePath,
        importPreview.fileHash
      );
      setIsImportModalOpen(false);
      setImportFilePath(null);
      setImportPreview(null);
      setMessage(
        `${res.imported} questões salvas em Questões. ${res.skippedDuplicates} duplicadas foram ignoradas e ${res.skippedInvalid} inválidas não foram importadas.`
      );
      loadQuestions();
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    } finally {
      setIsImporting(false);
    }
  };

  const handleExport = async () => {
    setIsExporting(true);
    setError(null);
    setMessage(null);
    try {
      const exportRes: QuestionExportResult = await exportQuestions();
      setMessage(
        `Banco exportado com sucesso! ${exportRes.exported} questões salvas em: ${exportRes.path}`
      );
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="grid min-w-0 gap-6">
      {/* 1. Hero Banner Header */}
      <section className="glass-hero relative min-w-0 rounded-3xl border border-white/12 p-4 text-white shadow-xl sm:p-6 lg:p-8">
        <div className="relative z-10 grid w-full min-w-0 max-w-3xl gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-blue-500/20 border border-blue-400/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-300 backdrop-blur-xs">
              Seu treino
            </span>
            <span className="text-xs font-medium text-slate-300/85">
              {questions.length} questões carregadas
            </span>
          </div>

          <div>
            <h2 className="font-heading text-2xl lg:text-3xl font-bold leading-tight tracking-tight text-white">
              Questões
            </h2>
            <p className="mt-2 w-full min-w-0 max-w-2xl break-words text-pretty text-sm leading-relaxed text-slate-200/85">
              Responda questões e acompanhe seus erros e acertos. Tudo fica salvo neste espaço.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsEditorOpen(true)}
              className={buttonPrimaryClass}
            >
              + Adicionar questão
            </button>
            <details className="relative">
              <summary className={`${buttonOutlineLightClass} cursor-pointer list-none`}>
                {questions.length === 0 ? "Importar questões" : "Importar ou exportar"}
              </summary>
              <div className="absolute left-0 top-full z-20 mt-2 grid min-w-56 gap-1 rounded-xl border border-line bg-card p-2 text-ink shadow-xl">
                <button type="button" onClick={handleStartImport} className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper">Importar arquivo JSON</button>
                <button type="button" onClick={() => setIsPdfImportOpen((open) => !open)} className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper">Importar questões de PDF</button>
                {questions.length > 0 && <button type="button" onClick={handleExport} disabled={isExporting} className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper disabled:opacity-50">{isExporting ? "Exportando..." : "Exportar questões (JSON)"}</button>}
              </div>
            </details>
          </div>
        </div>
      </section>

      {isPdfImportOpen && <PdfQuestionImport plan={plan} onClose={() => setIsPdfImportOpen(false)} onSaved={() => loadQuestions(0)} />}

      {error && (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-bold hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {message && (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs font-medium text-emerald-600">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-xs font-bold hover:underline"
          >
            ✕
          </button>
        </div>
      )}

      {/* Import JSON Modal */}
      {isImportModalOpen && importPreview && (
        <div className="glass-card rounded-2xl p-6 shadow-xl ring-1 ring-black/5 dark:ring-white/10 animate-fade-in border border-blue-500/30">
          <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
            <div>
              <Eyebrow>Importação de Questões</Eyebrow>
              <h3 className="font-heading text-lg font-bold text-ink">Prévia do Arquivo JSON</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsImportModalOpen(false);
                setImportPreview(null);
                setImportFilePath(null);
              }}
              className="text-xs text-muted hover:text-ink font-semibold"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="grid gap-4">
            <p className="text-xs text-muted break-all">
              <strong>Arquivo selecionado:</strong> {importFilePath}
            </p>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-paper p-3 text-center">
                <span className="text-[11px] font-semibold text-muted">Total Detectado</span>
                <p className="text-xl font-bold font-mono text-ink mt-0.5">{importPreview.total}</p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Válidas para Importar</span>
                <p className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300 mt-0.5">{importPreview.valid}</p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">Duplicadas</span>
                <p className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300 mt-0.5">{importPreview.duplicates}</p>
              </div>
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-red-700 dark:text-red-300">Inválidas</span>
                <p className="text-xl font-bold font-mono text-red-700 dark:text-red-300 mt-0.5">{importPreview.invalid}</p>
              </div>
            </div>

            {importPreview.issues.length > 0 && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs text-ink max-h-36 overflow-y-auto">
                <p className="font-bold text-amber-600 mb-1.5">Problemas encontrados na análise prévia:</p>
                <ul className="list-disc pl-4 space-y-1 text-muted">
                  {importPreview.issues.slice(0, 10).map((issue, idx) => (
                    <li key={idx}>
                      Item {issue.index}: {issue.message}
                    </li>
                  ))}
                  {importPreview.issues.length > 10 && (
                    <li className="font-semibold text-amber-600">
                      ... e mais {importPreview.issues.length - 10} apontamentos.
                    </li>
                  )}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportPreview(null);
                  setImportFilePath(null);
                }}
                className={buttonQuietClass}
                disabled={isImporting}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isImporting || importPreview.valid === 0}
                className={buttonPrimaryClass}
              >
                {isImporting ? "Importando..." : `Confirmar Importação (${importPreview.valid} questões)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {isNotebookEditorOpen && (
        <section
          className="glass-card rounded-2xl border border-amber-500/30 p-6 shadow-xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-notebook-title"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
            <div>
              <Eyebrow>Novo caderno local</Eyebrow>
              <h3 id="new-notebook-title" className="mt-1 font-heading text-lg font-bold text-ink">
                Organize questões por objetivo
              </h3>
            </div>
            <button
              type="button"
              className="text-xs font-semibold text-muted hover:text-ink"
              onClick={() => setIsNotebookEditorOpen(false)}
              disabled={isCreatingNotebook}
            >
              Fechar
            </button>
          </div>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2 sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreateNotebook();
            }}
          >
            <label className={fieldClass}>
              Nome do caderno
              <input
                className={inputClass}
                value={notebookNameInput}
                onChange={(event) => setNotebookNameInput(event.target.value)}
                placeholder="Ex.: Revisar Direito Constitucional"
                maxLength={120}
                autoFocus
                disabled={isCreatingNotebook}
              />
            </label>
            <label className={fieldClass}>
              Tipo de caderno
              <select
                className={selectClass}
                value={notebookKindInput}
                onChange={(event) =>
                  setNotebookKindInput(event.target.value as "manual" | "dynamic")
                }
                disabled={isCreatingNotebook}
              >
                <option value="manual">Manual: eu escolho as questões</option>
                <option value="dynamic">Dinâmico: usa um filtro salvo</option>
              </select>
            </label>
            {notebookKindInput === "dynamic" && (
              <label className={fieldClass}>
                Estado acompanhado
                <select
                  className={selectClass}
                  value={dynamicAttemptStatus}
                  onChange={(event) =>
                    setDynamicAttemptStatus(event.target.value as NotebookAttemptStatus)
                  }
                  disabled={isCreatingNotebook}
                >
                  <option value="incorrect">Última tentativa errada</option>
                  <option value="unanswered">Ainda inéditas</option>
                  <option value="correct">Última tentativa certa</option>
                </select>
              </label>
            )}
            {notebookKindInput === "dynamic" && (
              <p className="text-xs leading-relaxed text-muted sm:col-span-2">
                O filtro usará a matéria e o formato atualmente selecionados, quando houver.
              </p>
            )}
            <button
              type="submit"
              className={`${buttonPrimaryClass} sm:col-span-2 sm:justify-self-end`}
              disabled={isCreatingNotebook}
            >
              {isCreatingNotebook ? "Criando..." : "Criar Caderno"}
            </button>
          </form>
        </section>
      )}

      {/* Manual Editor Modal */}
      {isEditorOpen && (
        <QuestionEditor
          plan={plan}
          onCancel={() => setIsEditorOpen(false)}
          onSaved={handleQuestionCreated}
        />
      )}

      {/* 2. Main Question Grid */}
      <div className={`grid gap-6 ${selectedQuestion ? "xl:grid-cols-[minmax(330px,.85fr)_minmax(0,1.15fr)]" : ""}`}>
        {/* Left Question Selection List & Filters */}
        <section className="rounded-2xl border border-line bg-card p-5 lg:p-6 shadow-xs flex flex-col" aria-label="Questões disponíveis">
          <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
            <span className="text-xs font-medium text-muted">{filteredQuestions.length} questões na lista</span>
            {filteredQuestions.length > 0 && <button type="button" onClick={handleAnswerNext} disabled={!filteredQuestions.some((question) => (question.attemptsCount ?? 0) === 0)} className={`${buttonPrimaryClass} px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50`}>
              {filteredQuestions.some((question) => (question.attemptsCount ?? 0) === 0) ? "Responder próxima inédita" : "Todas já respondidas"}
            </button>}
          </div>

          <div className="mb-3 flex flex-wrap gap-2" aria-label="Atalhos de prática">
            <button type="button" className={buttonSecondaryClass} onClick={() => { setActiveNotebookId(ERROR_NOTEBOOK_ID); setStatusFilter("all"); setHistoryFilter("unanswered"); }}>Praticar inéditas</button>
            <button type="button" className={buttonSecondaryClass} onClick={() => { setActiveNotebookId(ERROR_NOTEBOOK_ID); setStatusFilter("all"); setHistoryFilter("last_incorrect"); }}>Revisar última resposta errada</button>
          </div>
          {subjectFilter && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>Assunto: {plan?.subjects.find((subject) => subject.id === subjectFilter)?.name ?? "Selecionado"}</span>
            <button type="button" className={buttonQuietClass} onClick={() => setSubjectFilter("")}>Limpar assunto</button>
          </div>}
          {(historyFilter === "unanswered" || historyFilter === "last_incorrect") && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>Filtro: {historyFilter === "unanswered" ? "questões inéditas" : "última resposta errada"}</span>
            <button type="button" className={buttonQuietClass} onClick={() => setHistoryFilter("")}>Limpar histórico</button>
          </div>}
          {(questions.length > 0 || hasActiveQuestionFilters) && <>
          <details className="mb-4 rounded-xl border border-line bg-paper px-3 py-2" open={isQuestionFiltersOpen}
            onToggle={(event) => setIsQuestionFiltersOpen((event.currentTarget as HTMLDetailsElement).open)}>
          <summary className="cursor-pointer text-xs font-semibold text-muted">Buscar, filtrar ou escolher caderno</summary>
          <div className="mt-3">
            <input type="text" aria-label="Buscar questões por texto, assunto, banca, órgão ou cargo" className={inputClass}
              placeholder="Buscar por enunciado, banca ou tema..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>

          {/* Status filter tabs */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-3.5 p-1 rounded-xl bg-card border border-line">
            <button
              type="button"
              onClick={() => { setStatusFilter("all"); setHistoryFilter(""); }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                statusFilter === "all"
                  ? "bg-card text-ink shadow-xs"
                  : "text-muted hover:text-ink"
              }`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter("flagged"); setHistoryFilter(""); }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                statusFilter === "flagged"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold shadow-xs"
                  : "text-muted hover:text-ink"
              }`}
               title={`Filtra as questões persistidas em ${activeNotebookName}`}
             >
               {activeNotebookName}
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter("unsolved"); setHistoryFilter(""); }}
              disabled={activeNotebook?.kind === "dynamic"}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                statusFilter === "unsolved"
                  ? "bg-card text-ink shadow-xs"
                  : "text-muted hover:text-ink"
              }`}
            >
              Inéditas
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter("correct"); setHistoryFilter(""); }}
              disabled={activeNotebook?.kind === "dynamic"}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                statusFilter === "correct"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold shadow-xs"
                  : "text-muted hover:text-ink"
              }`}
            >
              ✓ Acertos
            </button>
          </div>

          <div className="mb-3 mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className={fieldClass}>
              Caderno ativo
              <select
                className={selectClass}
                value={activeNotebookId}
                onChange={(event) => {
                  const nextNotebookId = event.target.value;
                  const nextNotebook = notebooks.find((item) => item.id === nextNotebookId);
                  setActiveNotebookId(nextNotebookId);
                  setStatusFilter(nextNotebook?.kind === "dynamic" ? "all" : "flagged");
                  setHistoryFilter("");
                }}
              >
                {notebooks.map((notebook) => (
                  <option key={notebook.id} value={notebook.id}>
                    {notebook.name} {notebook.kind === "dynamic" ? "(filtro)" : `(${notebook.questionCount})`}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={`${buttonSecondaryClass} min-h-11 px-3 text-xs`}
              onClick={() => setIsNotebookEditorOpen(true)}
            >
              + Novo
            </button>
          </div>

          <details className="mb-4 rounded-xl border border-line bg-paper px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-muted">Mais filtros <span className="font-normal">(banca, ano, situação e histórico)</span></summary>
          {/* Filtros combinados aplicados no banco antes da paginação */}
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <label className={fieldClass}>
              Assunto
              <select className={selectClass} value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
                <option value="">Todos os assuntos</option>
                {(plan?.subjects ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>
            <label className={fieldClass}>
              Formato
              <select className={selectClass} value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as "" | QuestionType)}>
                <option value="">Todos os formatos</option>
                <option value="multiple_choice">Múltipla escolha</option>
                <option value="true_false">Certo / Errado</option>
              </select>
            </label>
            <label className={fieldClass}>
              Banca
              <input className={inputClass} value={boardFilter} onChange={(event) => setBoardFilter(event.target.value)} maxLength={120} placeholder="Ex.: Cebraspe" />
            </label>
            <label className={fieldClass}>
              Ano da prova
              <input className={inputClass} type="number" min="1900" max="2200" step="1" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} placeholder="Todos os anos" />
            </label>
            <label className={fieldClass}>
              Situação da questão
              <select className={selectClass} value={questionStatusFilter} onChange={(event) => setQuestionStatusFilter(event.target.value as QuestionSummary["status"] | "")}>
                <option value="active">Ativas (padrão)</option>
                <option value="">Todas as situações</option>
                <option value="annulled">Anuladas</option>
                <option value="outdated">Desatualizadas</option>
                <option value="answer_changed">Gabarito alterado</option>
              </select>
            </label>
            <label className={fieldClass}>
              Histórico de resolução
              <select className={selectClass} value={historyFilter} onChange={(event) => { setHistoryFilter(event.target.value as HistoryFilter); setStatusFilter("all"); }} disabled={activeNotebook?.kind === "dynamic"}>
                <option value="">Todas as resoluções</option>
                <option value="unanswered">Inéditas</option>
                <option value="answered">Já respondidas</option>
                <option value="first_correct">Acerto na primeira tentativa</option>
                <option value="first_incorrect">Erro na primeira tentativa</option>
                <option value="last_correct">Última tentativa correta</option>
                <option value="last_incorrect">Última tentativa incorreta</option>
                <option value="repeated">Repetidas</option>
              </select>
            </label>
          </div>
          </details>
          </details>
          </>}

          {/* Questions Scrollable List */}
          <div className="grid gap-2 max-h-[520px] overflow-y-auto pr-1" aria-label="Lista de questões">
            {isLoading && questions.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted">
                Carregando banco de questões...
              </div>
            ) : filteredQuestions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-muted">
                <p className="text-xs font-semibold text-ink">
                  {!hasActiveQuestionFilters && questions.length === 0
                    ? "Seu banco de questões está vazio."
                    : "Nenhuma questão encontrada com estes filtros."}
                </p>
                <p className="mt-1 text-[11px]">
                  {!hasActiveQuestionFilters && questions.length === 0
                    ? "Importe um arquivo pelo menu acima ou adicione uma questão manualmente."
                    : "Tente redefinir os critérios de busca."}
                </p>
                {(questions.length > 0 || hasActiveQuestionFilters) && (
                  <div className="mt-3 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("all");
                        setSubjectFilter("");
                        setTypeFilter("");
                        setBoardFilter("");
                        setYearFilter("");
                        setQuestionStatusFilter("active");
                        setHistoryFilter("");
                        if (activeNotebook?.kind === "dynamic") {
                          setActiveNotebookId(ERROR_NOTEBOOK_ID);
                        }
                      }}
                      className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Limpar todos os filtros
                    </button>
                  </div>
                )}
              </div>
            ) : (
              filteredQuestions.map((q, idx) => {
                const isSelected = q.id === (selectedQuestion?.id ?? null);
                const hasAnswered = (q.attemptsCount ?? 0) > 0;
                const isCorrect = q.lastAttemptResult === "correct";
                const isIncorrect = q.lastAttemptResult === "incorrect";
                const isFlagged = isQuestionFlagged(q);

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setSelectedQuestionId(q.id);
                      setMessage(null);
                    }}
                    className={`flex flex-col text-left rounded-xl p-3 border transition-all duration-150 cursor-pointer active:scale-[0.99] ${
                      isSelected
                        ? "border-blue-600 bg-blue-600/10 text-ink shadow-xs ring-1 ring-blue-600/30"
                        : "border-line bg-paper hover:border-blue-500/30 hover:bg-paper-deep"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase">
                      <span className="text-blue-600 font-extrabold truncate">
                        {idx + 1}. {q.board || "Geral"} {q.examYear ? `(${q.examYear})` : ""}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isFlagged && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300 font-bold">
                            ★
                          </span>
                        )}
                        {isCorrect && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300 font-bold">
                            ✓ Acertou
                          </span>
                        )}
                        {isIncorrect && (
                          <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-red-700 dark:text-red-300 font-bold">
                            ✕ Errou
                          </span>
                        )}
                        {!hasAnswered && (
                          <span className="rounded bg-paper-deep px-1.5 py-0.5 text-muted">
                            Inédita
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-relaxed text-ink">
                      {q.statementMarkdown}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-muted font-medium">
                      <span>{q.subjectName || "Geral"}</span>
                      {q.questionType === "true_false" ? (
                        <span className="font-mono">C/E</span>
                      ) : (
                        <span className="font-mono">{q.options.map((option) => option.key).join("/")}</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {(hasMoreQuestions || resultsDirty) && (
            <div className="mt-3 grid gap-2">
              {hasMoreQuestions && (
                <button type="button" className={`${buttonSecondaryClass} w-full`} onClick={() => loadQuestions(questions.length)} disabled={isLoading}>
                  {isLoading ? "Carregando..." : "Carregar mais questões"}
                </button>
              )}
              {resultsDirty && (
                <button type="button" className={`${buttonQuietClass} w-full text-xs`} onClick={() => loadQuestions(0)} disabled={isLoading}>
                  Atualizar lista com filtros atuais
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right Question Resolution Canvas */}
        {selectedQuestion && (
        <section id="question-answer-panel" className="min-w-0 scroll-mt-6">
            <QuestionRunner
              key={selectedQuestion.id}
              question={selectedQuestion}
              timezone={timezone}
              currentIndex={currentIndex >= 0 ? currentIndex + 1 : 1}
              totalCount={filteredQuestions.length}
              hasPrevious={hasPrevious}
               hasNext={hasNext}
               isSavedNotebook={isQuestionFlagged(selectedQuestion)}
               notebookName={activeNotebookName}
               isNotebookDynamic={activeNotebook?.kind === "dynamic"}
               onToggleNotebook={() => handleToggleFlag(selectedQuestion.id)}
               isNotebookPending={notebookPendingQuestionId === selectedQuestion.id}
               notebookEntry={notebookEntryByQuestionId.get(selectedQuestion.id) ?? null}
               onSaveNotebookDetails={(reason, observation) =>
                 handleSaveNotebookDetails(selectedQuestion.id, reason, observation)
               }
                isInErrorNotebook={
                  (activeNotebookId === ERROR_NOTEBOOK_ID && isQuestionFlagged(selectedQuestion)) ||
                  errorNotebookQuestionIds.has(selectedQuestion.id)
                }
                autoAddErrors={autoAddErrors}
                onToggleAutoAddErrors={handleToggleAutoAddErrors}
                disableKeyboardShortcuts={isEditorOpen || isNotebookEditorOpen || Boolean(importPreview)}
                onAddToErrorNotebook={(reason) => handleAddToErrorNotebook(selectedQuestion.id, reason)}
               onPrevious={handlePreviousQuestion}
               onNext={handleNextQuestion}
               onAnswered={handleQuestionAnswered}
               onRevised={handleQuestionRevised}
               manualContests={manualContests}
               onContestRelationChanged={handleQuestionContestRelationChanged}
              />
        </section>
        )}
      </div>
    </div>
  );
}

type QuestionRunnerProps = {
  timezone: string;
  question: QuestionSummary;
  currentIndex: number;
  totalCount: number;
  hasPrevious: boolean;
  hasNext: boolean;
  isSavedNotebook: boolean;
  notebookName: string;
  isNotebookDynamic: boolean;
  isNotebookPending: boolean;
  notebookEntry: QuestionNotebookEntry | null;
  onToggleNotebook: () => void | Promise<void>;
  onSaveNotebookDetails: (
    reason: QuestionNotebookReason | null,
    observation: string | null,
  ) => void | Promise<void>;
  isInErrorNotebook: boolean;
  autoAddErrors: boolean;
  onToggleAutoAddErrors: (enabled: boolean) => void;
  disableKeyboardShortcuts: boolean;
  onAddToErrorNotebook: (reason?: QuestionNotebookReason | null) => void | Promise<void>;
  onPrevious: () => void;
  onNext: () => void;
  onAnswered: (result: AnswerQuestionResult) => void;
  onRevised: (result: ReviseQuestionResult) => void;
  manualContests: ManualContestSummary[];
  onContestRelationChanged: (question: QuestionSummary) => void;
};

function QuestionRunner({
  timezone,
  question,
  currentIndex,
  totalCount,
  hasPrevious,
  hasNext,
  isSavedNotebook,
  notebookName,
  isNotebookDynamic,
  isNotebookPending,
  notebookEntry,
  onToggleNotebook,
  onSaveNotebookDetails,
  isInErrorNotebook,
  autoAddErrors,
  onToggleAutoAddErrors,
  disableKeyboardShortcuts,
  onAddToErrorNotebook,
  onPrevious,
  onNext,
  onAnswered,
  onRevised,
  manualContests,
  onContestRelationChanged,
}: QuestionRunnerProps) {
  const startedAtRef = useRef(Date.now());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [eliminatedKeys, setEliminatedKeys] = useState<Set<string>>(() => new Set());
  const [confidence, setConfidence] = useState<QuestionConfidence>("certain");
  const [result, setResult] = useState<AnswerQuestionResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [isRevisionOpen, setIsRevisionOpen] = useState(false);
  const [revisionStatus, setRevisionStatus] = useState<QuestionSummary["status"]>(question.status);
  const [revisionAnswerKey, setRevisionAnswerKey] = useState(question.answerKey ?? "");
  const [revisionReason, setRevisionReason] = useState("");
  const [isRevisionSubmitting, setIsRevisionSubmitting] = useState(false);
  const [isContestRelationSubmitting, setIsContestRelationSubmitting] = useState(false);
  const [attachmentSources, setAttachmentSources] = useState<Record<string, string>>({});
  const [notebookReason, setNotebookReason] = useState<QuestionNotebookReason | null>(null);
  const [notebookObservation, setNotebookObservation] = useState("");
  const [isCreatingErrorFlashcard, setIsCreatingErrorFlashcard] = useState(false);
  const [errorFlashcardMessage, setErrorFlashcardMessage] = useState<string | null>(null);

  useEffect(() => {
    startedAtRef.current = Date.now();
    setSelectedKey(null);
    setEliminatedKeys(new Set());
    setConfidence("certain");
    setResult(null);
    setRunnerError(null);
    setErrorFlashcardMessage(null);
    setIsRevisionOpen(false);
    setRevisionReason("");
  }, [question.id]);

  useEffect(() => {
    setRevisionStatus(question.status);
    setRevisionAnswerKey(question.answerKey ?? "");
  }, [question.id, question.status, question.answerKey]);

  useEffect(() => {
    setNotebookReason(notebookEntry?.reason ?? null);
    setNotebookObservation(notebookEntry?.observation ?? "");
  }, [question.id, notebookName, notebookEntry?.notebookId, notebookEntry?.reason, notebookEntry?.observation]);

  useEffect(() => {
    let cancelled = false;
    setAttachmentSources({});
    getQuestionAttachmentSources({ questionId: question.id })
      .then((sources) => {
        if (!cancelled) setAttachmentSources(sources);
      })
      .catch((operationError: unknown) => {
        if (!cancelled) setRunnerError(getDesktopErrorMessage(operationError));
      });

    return () => {
      cancelled = true;
    };
  }, [question.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (disableKeyboardShortcuts) return;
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
      if (event.key === "ArrowLeft" && hasPrevious) {
        event.preventDefault();
        onPrevious();
        return;
      }
      if (event.key === "ArrowRight" && hasNext) {
        event.preventDefault();
        onNext();
        return;
      }
      if (result || isSubmitting || question.status !== "active") return;

      if (event.key === "Enter" && selectedKey) {
        event.preventDefault();
        void handleAnswer(selectedKey);
        return;
      }

      const upper = event.key.toUpperCase();
      const toggleEliminated = (key: string) => {
        setEliminatedKeys((current) => {
          const next = new Set(current);
          if (next.has(key)) {
            next.delete(key);
          } else {
            next.add(key);
          }
          return next;
        });
        setSelectedKey((current) => (current === key ? null : current));
      };
      if (question.questionType === "true_false") {
        if (upper === "C") {
          event.preventDefault();
          if (event.shiftKey) {
            toggleEliminated("true");
          } else {
            setEliminatedKeys((current) => {
              if (!current.has("true")) return current;
              const next = new Set(current);
              next.delete("true");
              return next;
            });
            setSelectedKey("true");
          }
        } else if (upper === "E") {
          event.preventDefault();
          if (event.shiftKey) {
            toggleEliminated("false");
          } else {
            setEliminatedKeys((current) => {
              if (!current.has("false")) return current;
              const next = new Set(current);
              next.delete("false");
              return next;
            });
            setSelectedKey("false");
          }
        }
      } else if (["A", "B", "C", "D", "E"].includes(upper)) {
        if (question.options.some((option) => option.key.toUpperCase() === upper)) {
          event.preventDefault();
          if (event.shiftKey) {
            toggleEliminated(upper);
          } else {
            setEliminatedKeys((current) => {
              if (!current.has(upper)) return current;
              const next = new Set(current);
              next.delete(upper);
              return next;
            });
            setSelectedKey(upper);
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disableKeyboardShortcuts, hasNext, hasPrevious, isSubmitting, onNext, onPrevious, question.options, question.questionType, question.status, result, selectedKey]);

  const handleRevise = async () => {
    const nextAnswerKey = revisionAnswerKey || null;
    if (!revisionReason.trim()) {
      setRunnerError("Informe o motivo da revisão.");
      return;
    }
    if (nextAnswerKey !== question.answerKey && revisionStatus !== "answer_changed") {
      setRunnerError("Uma alteração de gabarito precisa usar a situação \"Gabarito alterado\".");
      return;
    }
    if (nextAnswerKey === question.answerKey && revisionStatus === "answer_changed") {
      setRunnerError("Informe um gabarito diferente para marcar a questão como alterada.");
      return;
    }
    setIsRevisionSubmitting(true);
    setRunnerError(null);
    try {
      const revised = await reviseQuestion({
        questionId: question.id,
        status: revisionStatus,
        answerKey: nextAnswerKey,
        reason: revisionReason.trim(),
      });
      onRevised(revised);
      setIsRevisionOpen(false);
      setRevisionReason("");
    } catch (err: unknown) {
      setRunnerError(getDesktopErrorMessage(err));
    } finally {
      setIsRevisionSubmitting(false);
    }
  };

  const handleAnswer = async (keyOverride?: string | null) => {
    if (question.status !== "active" || isSubmitting || result) return;
    const keyToSubmit = keyOverride !== undefined ? keyOverride : selectedKey;
    if (keyToSubmit === null) {
      setSelectedKey(null);
    }
    setIsSubmitting(true);
    setRunnerError(null);
    try {
      const elapsedSeconds = Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000));
      const answered = await answerQuestion({
        questionId: question.id,
        selectedKey: keyToSubmit,
        confidence,
        elapsedSeconds,
      });
      setResult(answered);
      onAnswered(answered);
      if (autoAddErrors && answered.attempt.result === "incorrect" && !isInErrorNotebook) {
        void onAddToErrorNotebook();
      }
    } catch (err: unknown) {
      setRunnerError(getDesktopErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateErrorFlashcard = async () => {
    if (
      !result ||
      (result.attempt.result !== "incorrect" && !(isCorrect && confidence !== "certain")) ||
      isCreatingErrorFlashcard
    ) return;
    const answer = question.options.find((option) => option.key === result.attempt.answerKeyAtAttempt);
    const answerLabel = result.attempt.answerKeyAtAttempt === "true"
      ? "Certo"
      : result.attempt.answerKeyAtAttempt === "false"
        ? "Errado"
        : answer
          ? `${answer.key}: ${answer.text}`
          : formatAnswerKey(result.attempt.answerKeyAtAttempt);
    setIsCreatingErrorFlashcard(true);
    setRunnerError(null);
    setErrorFlashcardMessage(null);
    try {
      await createFlashcard({
        front: question.statementMarkdown,
        back: [
          `Gabarito: ${answerLabel}`,
          question.explanationMarkdown?.trim(),
        ].filter(Boolean).join("\n\n"),
        subjectId: question.subjectId,
        today: dateKeyForTimezone(timezone),
      });
      setErrorFlashcardMessage("Cartão criado e vinculado ao assunto; ele entrará na fila de revisão.");
    } catch (operationError: unknown) {
      setRunnerError(getDesktopErrorMessage(operationError));
    } finally {
      setIsCreatingErrorFlashcard(false);
    }
  };

  const handleContestRelationChange = async (
    contestId: string,
    relationType: QuestionContestRelationType | "",
  ) => {
    const currentRelation = question.contestRelations.find(
      (relation) => relation.contestId === contestId,
    );
    if ((currentRelation?.relationType ?? "") === relationType) return;

    setIsContestRelationSubmitting(true);
    setRunnerError(null);
    try {
      const updatedQuestion = await setQuestionContestRelation({
        questionId: question.id,
        contestId,
        relationType: relationType || "official_exam",
        included: relationType !== "",
      });
      onContestRelationChanged(updatedQuestion);
    } catch (err: unknown) {
      setRunnerError(getDesktopErrorMessage(err));
    } finally {
      setIsContestRelationSubmitting(false);
    }
  };

  const handleRetry = () => {
    startedAtRef.current = Date.now();
    setSelectedKey(null);
    setEliminatedKeys(new Set());
    setConfidence("certain");
    setResult(null);
    setRunnerError(null);
  };

  const isBlank = result ? result.attempt.result === "blank" : selectedKey === null;
  const isCorrect = result?.attempt.result === "correct";
  const isPending = result?.attempt.result === "pending";
  const answerKeyAtAttempt = result ? result.attempt.answerKeyAtAttempt : question.answerKey;

  return (
    <article className="rounded-2xl border border-line bg-card p-6 shadow-xs grid gap-5">
      {/* 1. Header: Navigation Controls & Question Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        {/* Navigation buttons and position counter */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevious}
            disabled={!hasPrevious}
            className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs ${
              !hasPrevious ? "opacity-35 cursor-not-allowed" : ""
            }`}
            title="Questão anterior"
          >
            ← Anterior
          </button>
          <span className="font-mono text-xs font-bold text-ink px-1.5">
            {currentIndex} de {totalCount} carregadas
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs ${
              !hasNext ? "opacity-35 cursor-not-allowed" : ""
            }`}
            title="Próxima questão"
          >
            Próxima →
          </button>
        </div>

        {/* Notebook flag button */}
        <button
          type="button"
          onClick={onToggleNotebook}
          disabled={isNotebookPending || isNotebookDynamic || question.status !== "active"}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer ${
            isSavedNotebook
              ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 font-bold"
              : "border border-line text-muted hover:bg-paper"
          }`}
          title={
            question.status !== "active"
              ? "Questões não ativas estão disponíveis somente para consulta"
              : isNotebookDynamic
                ? "Este caderno é atualizado pelo filtro salvo"
                : `Adicionar ou remover esta questão de ${notebookName}`
          }
        >
          {isNotebookDynamic
            ? "Filtro automático"
            : isNotebookPending
            ? "Salvando..."
            : isSavedNotebook
            ? `No ${notebookName}`
            : `Adicionar ao ${notebookName}`}
        </button>
      </div>

      {runnerError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-600">
          {runnerError}
        </div>
      )}

      {/* Meta tags badge bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {question.status !== "active" && (
          <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-700 dark:text-amber-300">
            {question.status === "annulled" ? "Anulada" : question.status === "outdated" ? "Desatualizada" : "Gabarito alterado"} · apenas consulta
          </span>
        )}
        {question.board && (
          <span className="rounded-md bg-blue-600/10 px-2.5 py-1 font-extrabold text-blue-600">
            {question.board}
          </span>
        )}
        {question.organization && (
          <span className="rounded-md border border-line bg-paper px-2.5 py-1 font-semibold text-ink">
            {question.organization} {question.examYear ? `(${question.examYear})` : ""}
          </span>
        )}
        <span className="rounded-md border border-line bg-paper px-2.5 py-1 font-medium text-muted">
          {question.subjectName || "Geral"}
        </span>
        {question.role && (
          <span className="rounded-md border border-line bg-paper px-2.5 py-1 font-normal text-muted">
            {question.role}
          </span>
        )}
      </div>

      {/* Statement */}
      <MarkdownContent
        source={question.statementMarkdown}
        attachmentSources={attachmentSources}
        className="question-body font-reading text-pretty text-[1.05rem] font-medium leading-[1.7] text-ink"
      />

      {/* Alternatives List */}
      <div className="grid gap-2.5 pt-2">
        {question.options.map((option) => {
          const isSelected = selectedKey === option.key;
          const isEliminated = !result && eliminatedKeys.has(option.key);
          const isCorrectKey = answerKeyAtAttempt !== null && option.key === answerKeyAtAttempt;
          const displayKey =
            option.key === "true" ? "C" : option.key === "false" ? "E" : option.key;

          let optionStyle =
            "border-line bg-paper/80 text-ink hover:border-blue-500/40 hover:bg-paper shadow-xs";
          if (result) {
            if (isCorrectKey) {
              optionStyle =
                "border-emerald-500 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200 font-semibold shadow-xs ring-1 ring-emerald-500/40";
            } else if (isSelected && answerKeyAtAttempt === null) {
              optionStyle =
                "border-blue-500 bg-blue-500/10 text-blue-950 dark:text-blue-200 ring-1 ring-blue-500/40";
            } else if (isSelected && !isCorrectKey) {
              optionStyle =
                "border-red-500 bg-red-500/10 text-red-950 dark:text-red-200 ring-1 ring-red-500/40";
            } else {
              optionStyle = "border-line bg-paper/40 text-muted opacity-50";
            }
          } else if (isSelected) {
            optionStyle =
              "border-blue-600 bg-blue-600/10 text-blue-950 dark:text-blue-200 font-bold ring-2 ring-blue-600/30 shadow-xs";
          } else if (isEliminated) {
            optionStyle =
              "border-dashed border-line bg-paper/40 text-muted opacity-60";
          }

          return (
            <div key={option.key} className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={() => {
                  if (result || question.status !== "active") return;
                  setEliminatedKeys((current) => {
                    if (!current.has(option.key)) return current;
                    const next = new Set(current);
                    next.delete(option.key);
                    return next;
                  });
                  setSelectedKey(option.key);
                }}
                disabled={!!result || question.status !== "active"}
                className={`flex flex-1 items-start gap-3.5 rounded-2xl border p-4 text-left text-xs transition-all duration-150 ease-out cursor-pointer active:scale-[0.99] ${optionStyle}`}
              >
                <span
                  className={`flex size-6.5 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold transition-transform ${
                    isSelected
                      ? "bg-blue-600 text-white shadow-xs scale-105"
                      : result && isCorrectKey
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-paper-deep text-muted border border-line"
                  }`}
                >
                  {displayKey}
                </span>
                <span className={`flex-1 leading-relaxed text-pretty text-[13px] ${isEliminated ? "line-through" : ""}`}>
                  {option.text}
                </span>
              </button>
              {!result && question.status === "active" && (
                <button
                  type="button"
                  onClick={() => {
                    setEliminatedKeys((current) => {
                      const next = new Set(current);
                      if (next.has(option.key)) {
                        next.delete(option.key);
                      } else {
                        next.add(option.key);
                      }
                      return next;
                    });
                    if (selectedKey === option.key) {
                      setSelectedKey(null);
                    }
                  }}
                  aria-pressed={isEliminated}
                  aria-label={`${isEliminated ? "Restaurar" : "Descartar"} alternativa ${displayKey}`}
                  title={`${isEliminated ? "Restaurar" : "Riscar / descartar"} alternativa ${displayKey} (Shift + ${displayKey})`}
                  className={`shrink-0 rounded-xl border px-2.5 text-xs font-semibold transition cursor-pointer ${
                    isEliminated
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "border-line bg-paper/60 text-muted hover:border-muted hover:text-ink"
                  }`}
                >
                  ✂
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Confidence Level Selector (visible before answering) */}
      {!result && question.status === "active" && (
        <div className="grid gap-2 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">
              Grau de Certeza na Resposta:
            </span>
            <span className="text-[11px] text-muted">
              {confidence === "certain" && "Certeza fundamentada"}
              {confidence === "doubt" && "Em dúvida entre opções"}
              {confidence === "guess" && "Palpite / chute"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setConfidence("certain")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer active:scale-[0.97] ${
                confidence === "certain"
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-500/30 font-bold"
                  : "border-line bg-paper/60 text-muted hover:bg-paper"
              }`}
            >
              <span>Certeza</span>
            </button>
            <button
              type="button"
              onClick={() => setConfidence("doubt")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer active:scale-[0.97] ${
                confidence === "doubt"
                  ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-2 ring-amber-500/30 font-bold"
                  : "border-line bg-paper/60 text-muted hover:bg-paper"
              }`}
            >
              <span>Dúvida</span>
            </button>
            <button
              type="button"
              onClick={() => setConfidence("guess")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer active:scale-[0.97] ${
                confidence === "guess"
                  ? "border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-300 ring-2 ring-purple-500/30 font-bold"
                  : "border-line bg-paper/60 text-muted hover:bg-paper"
              }`}
            >
              <span>Chute</span>
            </button>
          </div>
        </div>
      )}

      {/* Answer Button & Resolution Feedback */}
      <div className="flex items-center justify-between border-t border-line pt-4">
        {!result && question.status !== "active" ? (
          <p className="text-xs text-muted">Esta questão não aceita novas tentativas. O histórico permanece disponível.</p>
        ) : !result ? (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <button
              type="button"
              onClick={() => handleAnswer(null)}
              disabled={isSubmitting}
              className={buttonQuietClass}
              title="Registrar resposta em branco (estratégia para evitar penalidade de banca)"
            >
              Deixar em Branco
            </button>

            <button
              type="button"
              onClick={() => handleAnswer(selectedKey)}
              disabled={!selectedKey || isSubmitting}
              className={`${buttonPrimaryClass} ${
                !selectedKey ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              {isSubmitting ? "Gravando resposta..." : "Responder Questão"}
            </button>
            <p className="w-full text-[11px] text-muted">
              Atalhos: {question.questionType === "true_false" ? "C/E" : "A–E"} marcar · Shift+letra riscar (✂) · Enter responder · ←/→ navegar
            </p>
          </div>
        ) : (
          <div className="grid gap-3 w-full">
            {/* Banner of correctness */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-bold ${
                isBlank
                  ? "bg-paper-deep text-muted border border-line"
                  : isPending
                  ? "bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                  : isCorrect
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                  : "bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30"
              }`}
            >
              <div className="flex items-center gap-2">
                <span>
                  {isBlank
                    ? "Questão deixada em branco"
                    : isPending
                    ? "Resposta registrada; gabarito pendente"
                    : isCorrect
                    ? "Resposta correta"
                    : "Resposta incorreta"}
                </span>
                <span className="font-mono text-[11px] font-normal opacity-90">
                  {result.xpGranted > 0
                    ? `+${result.xpGranted} XP`
                    : "(0 XP - repetição ou limite atingido)"}
                </span>
                {!isBlank && (
                  <span className="text-[11px] font-normal opacity-80">
                    ({confidence === "certain" ? "certeza" : confidence === "doubt" ? "dúvida" : "chute"})
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold">
                Gabarito Oficial: <strong>{formatAnswerKey(answerKeyAtAttempt)}</strong>
              </span>
            </div>

            {/* Post-answer actions: Retry and Next */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {(result.attempt.result === "incorrect" ||
                (isCorrect && confidence !== "certain")) && (
                <div className="grid w-full gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <p className="text-xs font-bold text-ink">
                      {result.attempt.result === "incorrect" ? "Transforme o erro em revisão" : "Acertou com dúvida ou chute"}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {result.attempt.result === "incorrect"
                        ? "Guarde a questão no Caderno de Erros e, se ajudar, crie um cartão com o gabarito e a explicação."
                        : "Mesmo com acerto, vale registrar o ponto incerto para revisar depois."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onAddToErrorNotebook()}
                    disabled={isNotebookPending || isInErrorNotebook}
                    className={`${buttonSecondaryClass} text-xs`}
                  >
                    {isNotebookPending
                      ? "Salvando..."
                      : isInErrorNotebook
                        ? "No Caderno de Erros ✓"
                        : "Adicionar ao Caderno de Erros"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateErrorFlashcard()}
                    disabled={isCreatingErrorFlashcard || errorFlashcardMessage !== null}
                    className={`${buttonSecondaryClass} text-xs`}
                  >
                    {isCreatingErrorFlashcard
                      ? "Criando cartão..."
                      : errorFlashcardMessage
                        ? "Cartão criado"
                      : result.attempt.result === "incorrect"
                        ? "Criar flashcard deste erro"
                        : "Criar cartão de revisão"}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-amber-500/20 pt-2 sm:col-span-2">
                    <span className="text-[11px] font-semibold text-muted mr-1">Classificar motivo em 1 clique:</span>
                    {(
                      [
                        { id: "content", label: "Conteúdo" },
                        { id: "interpretation", label: "Interpretação" },
                        { id: "distraction", label: "Distração" },
                        { id: "forgetfulness", label: "Esquecimento" },
                      ] as const
                    ).map((item) => {
                      const isActiveReason = notebookReason === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={isActiveReason}
                          disabled={isNotebookPending}
                          onClick={() => {
                            setNotebookReason(item.id);
                            void onAddToErrorNotebook(item.id);
                          }}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                            isActiveReason
                              ? "border-amber-600 bg-amber-500/20 text-amber-800 dark:text-amber-200 font-bold"
                              : "border-amber-500/30 bg-card text-ink hover:border-amber-500 hover:bg-amber-500/10"
                          }`}
                        >
                          {isActiveReason ? `✓ ${item.label}` : item.label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-muted sm:col-span-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-blue-600"
                      checked={autoAddErrors}
                      onChange={(event) => onToggleAutoAddErrors(event.target.checked)}
                    />
                    Enviar erros automaticamente para o Caderno de Erros
                  </label>
                  {errorFlashcardMessage && <p className="text-xs text-emerald-700 sm:col-span-2" role="status">{errorFlashcardMessage}</p>}
                </div>
              )}
              <button
                type="button"
                onClick={handleRetry}
                className={buttonSecondaryClass}
              >
                ↺ Tentar Novamente
              </button>

              {hasNext && (
                <button
                  type="button"
                  onClick={onNext}
                  className={buttonPrimaryClass}
                >
                  Avançar para a Próxima →
                </button>
              )}
            </div>

            {/* Explanation / Justification */}
            {question.explanationMarkdown && (
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs leading-relaxed text-ink mt-1">
                <h5 className="font-bold text-blue-600 mb-1">Gabarito Comentado / Fundamentação</h5>
                <MarkdownContent
                  source={question.explanationMarkdown}
                  attachmentSources={attachmentSources}
                  className="text-muted leading-relaxed"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Administrative panels tucked neatly below the question */}
      <div className="grid gap-3 border-t border-line pt-4">
        {isSavedNotebook && !isNotebookDynamic && (
          <details className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-3">
            <summary className="cursor-pointer text-xs font-bold text-ink">
              Anotações em {notebookName} {notebookReason || notebookObservation ? "· preenchido" : "(opcional)"}
            </summary>
            <div className="mt-3 grid gap-3">
              <label className={fieldClass}>
                Motivo <span className="font-normal text-muted">(opcional)</span>
                <select
                  className={selectClass}
                  value={notebookReason ?? ""}
                  onChange={(event) =>
                    setNotebookReason(
                      event.target.value === ""
                        ? null
                        : (event.target.value as QuestionNotebookReason),
                    )
                  }
                  disabled={isNotebookPending || question.status !== "active"}
                >
                  <option value="">Ainda não classificado</option>
                  <option value="content">Conteúdo</option>
                  <option value="interpretation">Interpretação</option>
                  <option value="distraction">Distração</option>
                  <option value="forgetfulness">Esquecimento</option>
                </select>
              </label>
              <label className={fieldClass}>
                Observação <span className="font-normal text-muted">(opcional)</span>
                <textarea
                  className={`${textareaClass} min-h-[76px]`}
                  value={notebookObservation}
                  maxLength={5000}
                  onChange={(event) => setNotebookObservation(event.target.value)}
                  placeholder="Anote o que revisar ou o motivo da dúvida..."
                  disabled={isNotebookPending || question.status !== "active"}
                />
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  className={`${buttonSecondaryClass} min-h-9 px-3 text-xs`}
                  onClick={() =>
                    void onSaveNotebookDetails(
                      notebookReason,
                      notebookObservation.trim() || null,
                    )
                  }
                  disabled={isNotebookPending || question.status !== "active"}
                >
                  {isNotebookPending ? "Salvando..." : "Salvar anotação"}
                </button>
              </div>
            </div>
          </details>
        )}

        <details className="rounded-xl border border-line bg-paper/60 px-4 py-3">
          <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">
            Corrigir gabarito / situação da questão {question.revisionCount > 0 ? `(${question.revisionCount} revisão)` : ""}
          </summary>
          <div className="mt-3 grid gap-3">
            {question.revisionCount > 0 && question.attemptsCount > 0 && (
              <p className="text-[11px] text-muted">
                Primeira tentativa: <strong className="text-ink">{formatAttemptResult(question.firstAttemptResult)}</strong>
                {question.firstAttemptCurrentResult !== question.firstAttemptResult && (
                  <>; com o gabarito atual: <strong className="text-ink">{formatAttemptResult(question.firstAttemptCurrentResult)}</strong></>
                )}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={fieldClass}>
                Situação
                <select
                  className={selectClass}
                  value={revisionStatus}
                  onChange={(event) => setRevisionStatus(event.target.value as QuestionSummary["status"])}
                  disabled={isRevisionSubmitting}
                >
                  <option value="active">Ativa</option>
                  <option value="annulled">Anulada</option>
                  <option value="outdated">Desatualizada</option>
                  <option value="answer_changed">Gabarito alterado</option>
                </select>
              </label>
              <label className={fieldClass}>
                Gabarito atual
                <select
                  className={selectClass}
                  value={revisionAnswerKey}
                  onChange={(event) => setRevisionAnswerKey(event.target.value)}
                  disabled={isRevisionSubmitting}
                >
                  <option value="">Sem gabarito / pendente</option>
                  {question.options.map((option) => (
                    <option key={option.key} value={option.key}>
                      {formatAnswerKey(option.key)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={fieldClass}>
              Motivo da alteração
              <textarea
                className={`${textareaClass} min-h-[76px]`}
                value={revisionReason}
                maxLength={500}
                onChange={(event) => setRevisionReason(event.target.value)}
                placeholder="Ex.: banca publicou errata no gabarito definitivo."
                disabled={isRevisionSubmitting}
              />
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                className={`${buttonPrimaryClass} min-h-9 px-3 text-xs`}
                onClick={() => void handleRevise()}
                disabled={isRevisionSubmitting}
              >
                {isRevisionSubmitting ? "Registrando..." : "Registrar revisão"}
              </button>
            </div>
          </div>
        </details>

        {manualContests.length > 0 && (
          <details className="rounded-xl border border-line bg-paper/60 px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">
              Relação com concursos cadastrados ({question.contestRelations.length})
            </summary>
            <div className="mt-3 grid gap-2">
              {manualContests.map((contest) => {
                const relation = question.contestRelations.find(
                  (item) => item.contestId === contest.id,
                );
                return (
                  <label key={contest.id} className="grid gap-1.5 text-xs text-ink sm:grid-cols-[minmax(0,1fr)_minmax(190px,auto)] sm:items-center">
                    <span className="min-w-0 truncate" title={contest.name}>
                      {contest.name}
                    </span>
                    <select
                      className={selectClass}
                      value={relation?.relationType ?? ""}
                      onChange={(event) =>
                        void handleContestRelationChange(
                          contest.id,
                          event.target.value as QuestionContestRelationType | "",
                        )
                      }
                      disabled={isContestRelationSubmitting}
                    >
                      <option value="">Sem vínculo</option>
                      <option value="official_exam">
                        {formatQuestionContestRelation("official_exam")}
                      </option>
                      <option value="previous_exam">
                        {formatQuestionContestRelation("previous_exam")}
                      </option>
                      <option value="thematic_compatibility">
                        {formatQuestionContestRelation("thematic_compatibility")}
                      </option>
                    </select>
                  </label>
                );
              })}
              {isContestRelationSubmitting && (
                <p className="text-[11px] text-muted">Salvando relação...</p>
              )}
            </div>
          </details>
        )}
      </div>
    </article>
  );
}

function QuestionEditor({
  plan,
  onCancel,
  onSaved,
}: {
  plan: StudyPlan | null;
  onCancel: () => void;
  onSaved: (q: QuestionSummary) => void;
}) {
  const [statement, setStatement] = useState("");
  const [questionType, setQuestionType] = useState<QuestionType>("multiple_choice");
  const [subjectId, setSubjectId] = useState("");
  const [board, setBoard] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState("");
  const [year, setYear] = useState("");
  const [answerKey, setAnswerKey] = useState("");
  const [explanation, setExplanation] = useState("");

  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [optE, setOptE] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSave = async () => {
    if (isSubmitting) return;
    if (year.trim()) {
      const parsedYear = Number(year);
      if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2200) {
        setFormError("Informe um ano válido entre 1900 e 2200.");
        return;
      }
    }
    if (!statement.trim()) {
      setFormError("Informe o enunciado da questão.");
      return;
    }

    const options =
      questionType === "true_false"
        ? [
            { key: "true", text: "Certo" },
            { key: "false", text: "Errado" },
          ]
        : [
            { key: "A", text: optA.trim() },
            { key: "B", text: optB.trim() },
            { key: "C", text: optC.trim() },
            { key: "D", text: optD.trim() },
            { key: "E", text: optE.trim() },
          ].filter((option) => option.text.length > 0);

    if (questionType === "multiple_choice" && options.length < 2) {
      setFormError("Informe pelo menos duas alternativas com texto.");
      return;
    }

    if (answerKey && !options.some((option) => option.key === answerKey)) {
      setFormError("O gabarito selecionado precisa ter uma alternativa preenchida.");
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    const request: CreateQuestionRequest = {
      questionType,
      statementMarkdown: statement.trim(),
      options,
      answerKey: answerKey || null,
      explanationMarkdown: explanation.trim() || null,
      sourceName: "Cadastro Manual",
      board: board.trim() || null,
      organization: organization.trim() || null,
      role: role.trim() || null,
      examYear: year ? Number(year) : null,
      subjectId: subjectId || null,
    };

    try {
      const q = await createQuestion(request);
      onSaved(q);
    } catch (err: unknown) {
      setFormError(getDesktopErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="question-editor-title"
        className="flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-blue-500/30 bg-card p-4 shadow-2xl animate-fade-in sm:max-h-[calc(100dvh-3rem)] sm:p-6"
      >
      <div className="mb-4 flex shrink-0 items-center justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <Eyebrow>Cadastro Manual</Eyebrow>
          <h3 id="question-editor-title" className="font-heading text-lg font-bold text-ink">Nova Questão</h3>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 whitespace-nowrap text-xs font-semibold text-muted hover:text-ink"
        >
          ✕ Cancelar
        </button>
      </div>

      {formError && (
        <p className="mb-4 shrink-0 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600">
          {formError}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={fieldClass}>
            Formato
            <select
              className={selectClass}
              value={questionType}
              onChange={(e) => {
                const t = e.target.value as QuestionType;
                setQuestionType(t);
                setAnswerKey("");
              }}
            >
              <option value="multiple_choice">Múltipla Escolha (A-E)</option>
              <option value="true_false">Certo / Errado (C/E)</option>
            </select>
          </label>

          <label className={fieldClass}>
            Disciplina
            <select
              className={selectClass}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">Selecione a disciplina</option>
              {(plan?.subjects ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className={fieldClass}>
            Resposta correta
            <select
              className={selectClass}
              value={answerKey}
              onChange={(e) => setAnswerKey(e.target.value)}
            >
              <option value="">Ainda não informado</option>
              {questionType === "true_false" ? (
                <>
                  <option value="true">Certo (C)</option>
                  <option value="false">Errado (E)</option>
                </>
              ) : (
                <>
                  <option value="A">Alternativa A</option>
                  <option value="B">Alternativa B</option>
                  <option value="C">Alternativa C</option>
                  <option value="D">Alternativa D</option>
                  <option value="E">Alternativa E</option>
                </>
              )}
            </select>
          </label>
        </div>

        <details className="rounded-xl border border-line bg-paper p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Dados opcionais da prova (banca, órgão, cargo e ano)</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
          <label className={fieldClass}>
            Banca <span className="text-muted font-normal">(opcional)</span>
            <input
              type="text"
              className={inputClass}
              placeholder="Ex.: Cebraspe"
              value={board}
              onChange={(e) => setBoard(e.target.value)}
            />
          </label>

          <label className={fieldClass}>
            Órgão <span className="text-muted font-normal">(opcional)</span>
            <input
              type="text"
              className={inputClass}
              placeholder="Ex.: STF"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
            />
          </label>

          <label className={fieldClass}>
            Cargo <span className="text-muted font-normal">(opcional)</span>
            <input
              type="text"
              className={inputClass}
              placeholder="Ex.: Analista"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </label>

          <label className={fieldClass}>
            Ano <span className="text-muted font-normal">(opcional)</span>
            <input
              type="number"
              className={inputClass}
              placeholder="Ex.: 2025"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </label>
          </div>
        </details>

        <label className={fieldClass}>
          Enunciado da Questão
          <textarea
            className={textareaClass}
            rows={4}
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder="Digite o texto do enunciado ou caso prático da questão..."
          />
        </label>

        {questionType === "multiple_choice" && (
          <div className="grid gap-2.5">
            <span className="text-xs font-semibold text-ink">Alternativas:</span>
            <div className="grid gap-2">
              <div className="flex items-center gap-2">
                <span className="size-7 flex items-center justify-center font-mono font-bold rounded-lg bg-paper-deep text-xs text-muted">
                  A
                </span>
                <input
                  type="text"
                  className={inputClass}
                  placeholder="Texto da Alternativa A"
                  value={optA}
                  onChange={(e) => setOptA(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="size-7 flex items-center justify-center font-mono font-bold rounded-lg bg-paper-deep text-xs text-muted">
                  B
                </span>
                <input
                  type="text"
                  className={inputClass}
                  placeholder="Texto da Alternativa B"
                  value={optB}
                  onChange={(e) => setOptB(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="size-7 flex items-center justify-center font-mono font-bold rounded-lg bg-paper-deep text-xs text-muted">
                  C
                </span>
                <input
                  type="text"
                  className={inputClass}
                  placeholder="Texto da Alternativa C"
                  value={optC}
                  onChange={(e) => setOptC(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="size-7 flex items-center justify-center font-mono font-bold rounded-lg bg-paper-deep text-xs text-muted">
                  D
                </span>
                <input
                  type="text"
                  className={inputClass}
                  placeholder="Texto da Alternativa D"
                  value={optD}
                  onChange={(e) => setOptD(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="size-7 flex items-center justify-center font-mono font-bold rounded-lg bg-paper-deep text-xs text-muted">
                  E
                </span>
                <input
                  type="text"
                  className={inputClass}
                  placeholder="Texto da Alternativa E (opcional)"
                  value={optE}
                  onChange={(e) => setOptE(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        <details className="rounded-xl border border-line bg-paper p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Adicionar explicação (opcional)</summary>
          <label className={`${fieldClass} mt-3`}>
            Explicação da resposta
            <textarea
              className={textareaClass}
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Artigo de lei, jurisprudência ou explicação da banca..."
            />
          </label>
        </details>

      </div>
      </div>
      <div className="mt-3 flex shrink-0 justify-end gap-2 border-t border-line bg-card pt-3">
          <button
            type="button"
            onClick={onCancel}
            className={buttonQuietClass}
            disabled={isSubmitting}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className={buttonPrimaryClass}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Salvando..." : "Salvar Questão"}
          </button>
      </div>
      </section>
    </div>
  );
}

function formatAttemptResult(value: string | null): string {
  if (value === "correct") return "Acerto";
  if (value === "incorrect") return "Erro";
  if (value === "blank") return "Em branco";
  if (value === "pending") return "Gabarito pendente";
  return "Não informado";
}
