import { useMemo, useState, useEffect } from "react";
import { FiCheck, FiClock, FiPlus, FiStar } from "react-icons/fi";
import { toast } from "sonner";
import {
  createPreparation,
  createExternalQuestionBatch,
  correctStudySessionDuration,
  createManualStudy,
  exportStudyProgressCsv,
  getDesktopErrorMessage,
  getExternalQuestionBatches,
  getGamificationOverview,
  getQuestionPerformance,
  getStudyPlan,
  getStudyProgressWithPeriod,
  type ProgressPeriodAnalytics,
} from "../../shared/api";
import type {
  ExternalQuestionBatchSummary,
  GamificationOverview,
  QuestionPerformanceSummary,
  StudyHistoryEntry,
  StudyPlan,
  StudyProgressSummary,
  StudySessionDifficulty,
} from "../../shared/desktop/contracts";
import { GamificationMilestonesPanel } from "./GamificationMilestonesPanel";
import { dateKeyForTimezone, displayTimezone } from "../../shared/date";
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

type ProgressViewProps = {
  refreshKey: number;
  showGamification: boolean;
  timezone: string;
  onOpenToday: () => void;
  onDataChanged: () => void;
};

// Level definitions based on total XP
function calculateLevel(totalXp: number): {
  level: number;
  title: string;
  currentXpInLevel: number;
  xpRequiredForNextLevel: number;
  percent: number;
} {
  const xpPerLevel = 250;
  const level = Math.max(1, Math.floor(totalXp / xpPerLevel) + 1);
  const currentXpInLevel = totalXp % xpPerLevel;
  const xpRequiredForNextLevel = xpPerLevel;
  const percent = Math.min(100, Math.round((currentXpInLevel / xpPerLevel) * 100));

  const titles = [
    "Iniciante Dedicado",
    "Estudante Focado",
    "Concurseiro Estratégico",
    "Avançado no Ciclo",
    "Especialista do Edital",
    "Quase Nomeado",
    "Mestre dos Concursos",
  ];
  const title = titles[Math.min(level - 1, titles.length - 1)];

  return { level, title, currentXpInLevel, xpRequiredForNextLevel, percent };
}

export function ProgressView({ refreshKey, showGamification, timezone, onOpenToday, onDataChanged }: ProgressViewProps) {
  const [summary, setSummary] = useState<StudyProgressSummary | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const setActionMessage = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
  const setActionError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const [isManualFormOpen, setIsManualFormOpen] = useState(false);
  const [progressTab, setProgressTab] = useState<"overview" | "history">("overview");
  const [periodDays, setPeriodDays] = useState<7 | 30 | 90 | "all">(7);
  const [periodAnalytics, setPeriodAnalytics] = useState<ProgressPeriodAnalytics | null>(null);
  const [manualTitle, setManualTitle] = useState("");
  const [manualDate, setManualDate] = useState(() => dateKeyForTimezone(timezone));
  const [manualMinutes, setManualMinutes] = useState("30");
  const [manualSubjectId, setManualSubjectId] = useState("");
  const [manualSummary, setManualSummary] = useState("");
  const [manualDifficulty, setManualDifficulty] = useState<StudySessionDifficulty | "">("");
  const [manualNextSteps, setManualNextSteps] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [correctionMinutes, setCorrectionMinutes] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const [questionPerformance, setQuestionPerformance] = useState<QuestionPerformanceSummary | null>(null);
  const [externalBatches, setExternalBatches] = useState<ExternalQuestionBatchSummary[]>([]);
  const [questionMetricsError, setQuestionMetricsError] = useState<string | null>(null);
  const [isQuestionMetricsLoading, setIsQuestionMetricsLoading] = useState(true);
  const [isExternalFormOpen, setIsExternalFormOpen] = useState(false);
  const [externalDate, setExternalDate] = useState(() => dateKeyForTimezone(timezone));
  const [externalSource, setExternalSource] = useState("");
  const [externalSubjectId, setExternalSubjectId] = useState("");
  const [externalAnswered, setExternalAnswered] = useState("");
  const [externalCorrect, setExternalCorrect] = useState("");
  const [isSavingExternal, setIsSavingExternal] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [gamificationOverview, setGamificationOverview] = useState<GamificationOverview | null>(null);
  const [isGamificationLoading, setIsGamificationLoading] = useState(false);
  const [gamificationError, setGamificationError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    const todayKey = dateKeyForTimezone(timezone);

    const loadProgressAndGamification = async () => {
      if (showGamification) {
        setIsGamificationLoading(true);
        try {
          const overview = await getGamificationOverview(todayKey);
          if (!cancelled) {
            setGamificationOverview(overview);
            setGamificationError(null);
          }
        } catch (operationError: unknown) {
          if (!cancelled) {
            setGamificationError(getDesktopErrorMessage(operationError));
          }
        } finally {
          if (!cancelled) {
            setIsGamificationLoading(false);
          }
        }
      } else {
        setGamificationOverview(null);
        setGamificationError(null);
        setIsGamificationLoading(false);
      }

      try {
        const loadedSummary = await getStudyProgressWithPeriod(todayKey, periodDays);
        if (!cancelled) {
          setSummary(loadedSummary);
          setPeriodAnalytics(loadedSummary.periodAnalytics ?? null);
          setError(null);
        }
      } catch (operationError: unknown) {
        if (!cancelled) {
          setError(getDesktopErrorMessage(operationError));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadProgressAndGamification();

    getStudyPlan()
      .then((loadedPlan) => {
        if (!cancelled) setPlan(loadedPlan);
      })
      .catch(() => {
        if (!cancelled) setPlan(null);
      });

    setIsQuestionMetricsLoading(true);
    Promise.all([getQuestionPerformance(todayKey), getExternalQuestionBatches()])
      .then(([performance, batches]) => {
        if (!cancelled) {
          setQuestionPerformance(performance);
          setExternalBatches(batches);
          setQuestionMetricsError(null);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) setQuestionMetricsError(getDesktopErrorMessage(operationError));
      })
      .finally(() => {
        if (!cancelled) setIsQuestionMetricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey, retryVersion, showGamification, timezone, periodDays]);

  const levelInfo = useMemo(() => {
    return calculateLevel(summary?.totalXp ?? 0);
  }, [summary?.totalXp]);

  const primaryPreparation = plan?.preparations.find((preparation) => preparation.isPrimary) ?? plan?.preparations[0];
  const availableSubjects = plan?.subjects.filter(
    (subject) => subject.preparationId === primaryPreparation?.id,
  ) ?? [];

  const ensureStudyPreparation = async () => {
    if (primaryPreparation) return primaryPreparation;
    const created = await createPreparation({
      name: "Meus estudos",
      organization: null,
      role: null,
      board: null,
      examDate: null,
      makePrimary: true,
    });
    setPlan(await getStudyPlan());
    onDataChanged();
    return created;
  };

  const handleCreateManualStudy = async () => {
    const minutes = Number(manualMinutes);
    if (!manualTitle.trim() || !manualDate.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 10_080) {
      setActionError("Informe título, data e uma duração entre 1 e 10.080 minutos.");
      return;
    }

    setActionError(null);
    setActionMessage(null);
    setIsSavingManual(true);
    try {
      const preparation = await ensureStudyPreparation();
      const result = await createManualStudy({
        preparationId: preparation.id,
        subjectId: manualSubjectId || null,
        title: manualTitle,
        studiedOn: manualDate,
        effectiveSeconds: minutes * 60,
        summaryMarkdown: manualSummary.trim() ? manualSummary : null,
        difficulty: manualDifficulty || null,
        nextSteps: manualNextSteps.trim() ? manualNextSteps : null,
      });
      setActionMessage(
        primaryPreparation
          ? "Estudo salvo em Progresso."
          : "Estudo salvo em Progresso, em Meus estudos.",
      );
      setIsManualFormOpen(false);
      setManualTitle("");
      setManualSummary("");
      setManualNextSteps("");
      setManualDifficulty("");
      setRetryVersion((current) => current + 1);
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleCreateExternalBatch = async () => {
    setActionError("Registro de lote externo ainda não está disponível na versão Web.");
    setActionMessage(null);
  };
  void createExternalQuestionBatch;

  const startDurationCorrection = (session: StudyHistoryEntry) => {
    setEditingSessionId(session.sessionId);
    setCorrectionMinutes(Math.round(session.effectiveSeconds / 60).toString());
    setCorrectionReason("");
    setActionError(null);
    setActionMessage(null);
  };

  const handleCorrectDuration = async (session: StudyHistoryEntry) => {
    const minutes = Number(correctionMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 10_080) {
      setActionError("Informe uma duração entre 0 e 10.080 minutos.");
      return;
    }
    if (!correctionReason.trim()) {
      setActionError("Informe por que está alterando a duração, para deixar o histórico claro.");
      return;
    }

    setActionError(null);
    setActionMessage(null);
    setIsSavingCorrection(true);
    try {
      const result = await correctStudySessionDuration({
        sessionId: session.sessionId,
        effectiveSeconds: minutes * 60,
        reason: correctionReason,
      });
      const deltaMessage = !showGamification
        ? "Duração corrigida; o painel de gamificação está oculto."
        : result.xpDelta === 0
          ? "O XP não mudou."
          : `Variação de XP: ${result.xpDelta > 0 ? "+" : ""}${result.xpDelta}.`;
      setActionMessage(`Duração corrigida. ${deltaMessage}`);
      setEditingSessionId(null);
      setCorrectionReason("");
      setRetryVersion((current) => current + 1);
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSavingCorrection(false);
    }
  };

  const subjectActivity = useMemo(() => {
    const activity = new Map<string, { name: string; sessions: number; effectiveSeconds: number }>();

    for (const session of summary?.recentSessions ?? []) {
      const name = session.subjectName || "Geral";
      const current = activity.get(name) ?? { name, sessions: 0, effectiveSeconds: 0 };
      activity.set(name, {
        name,
        sessions: current.sessions + 1,
        effectiveSeconds: current.effectiveSeconds + session.effectiveSeconds,
      });
    }

    return [...activity.values()].sort((left, right) => right.effectiveSeconds - left.effectiveSeconds);
  }, [summary?.recentSessions]);

  if (isLoading && !summary) {
    return <ProgressState message="Carregando dados de evolução..." />;
  }

  if (error || !summary) {
    return (
      <ProgressState
        message={error ?? "Não foi possível carregar o histórico de evolução."}
        isError
        onRetry={() => setRetryVersion((current) => current + 1)}
      />
    );
  }

  const hasQuestionActivity = questionPerformance !== null && (
    questionPerformance.firstAttemptGraded > 0 ||
    questionPerformance.repeatGraded > 0 ||
    questionPerformance.externalAnswered > 0 ||
    questionPerformance.externalBatches > 0
  );

  const handleExportCsv = async () => {
    setIsExportingCsv(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const result = await exportStudyProgressCsv();
      setActionMessage(
        `Evolução exportada com ${result.rowCount} dia(s) de estudo: ${result.path}`,
      );
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setIsExportingCsv(false);
    }
  };

  return (
    <div className="grid gap-5">
      {/* 1. Cabeçalho compacto */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-heading text-xl font-extrabold tracking-tight text-ink">
              Progresso de estudo
            </h2>
            <p className="mt-1 text-xs text-muted">
              Acompanhe horas líquidas, constância semanal e desempenho em questões.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper p-1 text-xs" role="group" aria-label="Período do relatório">
              {(
                [
                  { id: 7, label: "7d" },
                  { id: 30, label: "30d" },
                  { id: 90, label: "90d" },
                  { id: "all", label: "Tudo" },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  aria-pressed={periodDays === opt.id}
                  onClick={() => setPeriodDays(opt.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                    periodDays === opt.id ? "bg-card text-ink shadow-xs" : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper p-1 text-xs" role="tablist" aria-label="Abas de progresso">
              <button
                type="button"
                role="tab"
                aria-selected={progressTab === "overview"}
                onClick={() => setProgressTab("overview")}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                  progressTab === "overview" ? "bg-blue-600 text-white shadow-xs" : "text-muted hover:text-ink"
                }`}
              >
                Visão geral
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={progressTab === "history"}
                onClick={() => setProgressTab("history")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                  progressTab === "history" ? "bg-blue-600 text-white shadow-xs" : "text-muted hover:text-ink"
                }`}
              >
                <FiClock className="size-3.5" aria-hidden="true" />
                <span>Histórico ({summary.recentSessions.length})</span>
              </button>
            </div>
            <button
              type="button"
              className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
              onClick={() => {
                setIsManualFormOpen((current) => !current);
                setActionError(null);
                setActionMessage(null);
              }}
            >
              <FiPlus className="size-3.5" aria-hidden="true" />
              <span>{isManualFormOpen ? "Fechar registro" : "Registrar estudo manual"}</span>
            </button>
          </div>
        </div>
      </section>

      {isManualFormOpen ? (
        <section className="glass-card rounded-2xl p-5 lg:p-6" aria-labelledby="manual-study-heading">
          <div className="border-b border-line pb-3">
            <Eyebrow>Registro manual</Eyebrow>
            <h3 id="manual-study-heading" className="mt-1 font-heading text-lg font-bold text-ink">
              Estudo realizado fora do cronômetro
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
              Registre uma leitura, aula ou revisão feita fora do app. O tempo aparece no seu histórico de estudos.
            </p>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className={fieldClass} htmlFor="manual-study-title">
              Título
              <input
                id="manual-study-title"
                className={inputClass}
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                placeholder="Ex.: Revisão de anotações"
                disabled={isSavingManual}
              />
            </label>
            <label className={fieldClass} htmlFor="manual-study-date">
              Data do estudo
              <input
                id="manual-study-date"
                className={inputClass}
                type="date"
                value={manualDate}
                onChange={(event) => setManualDate(event.target.value)}
                disabled={isSavingManual}
              />
            </label>
            <label className={fieldClass} htmlFor="manual-study-minutes">
              Duração efetiva (minutos)
              <input
                id="manual-study-minutes"
                className={inputClass}
                type="number"
                min="1"
                max="10080"
                step="1"
                value={manualMinutes}
                onChange={(event) => setManualMinutes(event.target.value)}
                disabled={isSavingManual}
              />
            </label>
            <label className={fieldClass} htmlFor="manual-study-subject">
              Assunto <span className="font-normal text-muted">(opcional)</span>
              <select
                id="manual-study-subject"
                className={selectClass}
                value={manualSubjectId}
                onChange={(event) => setManualSubjectId(event.target.value)}
                disabled={isSavingManual}
              >
                <option value="">Geral da preparação</option>
                {availableSubjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.name}</option>
                ))}
              </select>
            </label>
            <details className="sm:col-span-2 rounded-xl border border-line bg-paper/40 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-ink">Adicionar detalhes (opcional)</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className={fieldClass} htmlFor="manual-study-difficulty">
                  Como foi o estudo?
                  <select
                    id="manual-study-difficulty"
                    className={selectClass}
                    value={manualDifficulty}
                    onChange={(event) => setManualDifficulty(event.target.value as StudySessionDifficulty | "")}
                    disabled={isSavingManual}
                  >
                    <option value="">Não informar</option>
                    <option value="easy">Fácil</option>
                    <option value="normal">Regular</option>
                    <option value="hard">Difícil</option>
                  </select>
                </label>
                <label className={`${fieldClass} sm:col-span-2`} htmlFor="manual-study-summary">
                  Resumo
                  <textarea
                    id="manual-study-summary"
                    className={textareaClass}
                    rows={3}
                    value={manualSummary}
                    onChange={(event) => setManualSummary(event.target.value)}
                    placeholder="O que foi estudado?"
                    disabled={isSavingManual}
                  />
                </label>
                <label className={`${fieldClass} sm:col-span-2`} htmlFor="manual-study-next-steps">
                  O que revisar depois?
                  <textarea
                    id="manual-study-next-steps"
                    className={textareaClass}
                    rows={2}
                    value={manualNextSteps}
                    onChange={(event) => setManualNextSteps(event.target.value)}
                    placeholder="Ex.: revisar os tópicos com mais erros"
                    disabled={isSavingManual}
                  />
                </label>
              </div>
            </details>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={buttonQuietClass} onClick={() => setIsManualFormOpen(false)} disabled={isSavingManual}>
              Cancelar
            </button>
            <button type="button" className={buttonPrimaryClass} onClick={handleCreateManualStudy} disabled={isSavingManual}>
              {isSavingManual ? "Registrando..." : "Salvar estudo manual"}
            </button>
          </div>
        </section>
      ) : null}

      {isExternalFormOpen && (
        <section className="glass-card rounded-2xl p-5 lg:p-6" aria-labelledby="external-batch-heading">
          <div className="border-b border-line pb-3">
            <Eyebrow>Resolução fora do app</Eyebrow>
            <h3 id="external-batch-heading" className="mt-1 font-heading text-lg font-bold text-ink">Questões respondidas fora do CursouCon</h3>
            <p className="mt-2 text-xs text-muted">Informe quantas questões respondeu e acertou. Elas não serão adicionadas à sua lista de Questões.</p>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={fieldClass}>
              Data da resolução
              <input className={inputClass} type="date" value={externalDate} onChange={(event) => setExternalDate(event.target.value)} disabled={isSavingExternal} />
            </label>
            <label className={fieldClass}>
              Assunto <span className="font-normal text-muted">(opcional)</span>
              <select className={selectClass} value={externalSubjectId} onChange={(event) => setExternalSubjectId(event.target.value)} disabled={isSavingExternal}>
                <option value="">Geral da preparação</option>
                {availableSubjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>
            <label className={fieldClass}>
              Questões respondidas
              <input className={inputClass} type="number" min="1" step="1" value={externalAnswered} onChange={(event) => setExternalAnswered(event.target.value)} disabled={isSavingExternal} placeholder="Ex.: 40" />
            </label>
            <label className={fieldClass}>
              Acertos
              <input className={inputClass} type="number" min="0" step="1" max={externalAnswered || undefined} value={externalCorrect} onChange={(event) => setExternalCorrect(event.target.value)} disabled={isSavingExternal} placeholder="Ex.: 28" />
            </label>
            <label className={`${fieldClass} sm:col-span-2`}>
              Onde respondeu <span className="font-normal text-muted">(opcional)</span>
              <input className={inputClass} value={externalSource} onChange={(event) => setExternalSource(event.target.value)} maxLength={160} disabled={isSavingExternal} placeholder="Ex.: Caderno impresso ou site" />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
            <button type="button" className={buttonQuietClass} onClick={() => setIsExternalFormOpen(false)} disabled={isSavingExternal}>Cancelar</button>
            <button type="button" className={buttonPrimaryClass} onClick={() => void handleCreateExternalBatch()} disabled={isSavingExternal}>
              {isSavingExternal ? "Salvando..." : "Registrar respostas"}
            </button>
          </div>
        </section>
      )}

      {/* Top 3 Large KPI Cards (Estudaqui + Aprovado style) */}
      {(() => {
        const totalGraded = (questionPerformance?.firstAttemptGraded ?? 0) + (questionPerformance?.repeatGraded ?? 0) + (questionPerformance?.externalAnswered ?? 0);
        const totalCorrect = (questionPerformance?.firstAttemptCorrect ?? 0) + (questionPerformance?.repeatCorrect ?? 0) + (questionPerformance?.externalCorrect ?? 0);
        const totalWrong = Math.max(0, totalGraded - totalCorrect);
        const accuracy = totalGraded > 0 ? Math.round((totalCorrect / totalGraded) * 100) : null;
        const accuracyColor =
          accuracy === null
            ? "text-muted"
            : accuracy >= 80
              ? "text-emerald-600 dark:text-emerald-400"
              : accuracy >= 70
                ? "text-amber-600 dark:text-amber-400"
                : "text-red-600 dark:text-red-400";

        // Last 7 days bar chart data from recentSessions
        const todayIso = dateKeyForTimezone(timezone);
        const last7Keys = Array.from({ length: 7 }, (_, idx) => {
          const d = new Date(`${todayIso}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() - (6 - idx));
          return d.toISOString().slice(0, 10);
        });
        const secondsByDay = new Map<string, number>();
        for (const session of summary.recentSessions) {
          const parsedEndedAt = new Date(session.endedAt);
          const key = Number.isNaN(parsedEndedAt.getTime())
            ? session.endedAt.slice(0, 10)
            : dateKeyForTimezone(timezone, parsedEndedAt);
          secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + session.effectiveSeconds);
        }
        const bars = last7Keys.map((key) => ({
          key,
          label: key.slice(8, 10) + "/" + key.slice(5, 7),
          seconds: secondsByDay.get(key) ?? 0,
          isToday: key === todayIso,
        }));
        const maxBarSeconds = Math.max(1800, ...bars.map((b) => b.seconds));

        // 16-week (112 days) lightweight heatmap
        const heatmapDays = Array.from({ length: 112 }, (_, idx) => {
          const d = new Date(`${todayIso}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() - (111 - idx));
          const key = d.toISOString().slice(0, 10);
          const secs = secondsByDay.get(key) ?? 0;
          return { key, secs };
        });
        const activeDaysCount = heatmapDays.filter((day) => day.secs > 0).length;

        return (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores principais">
              <div className="rounded-2xl border border-line bg-card p-4 shadow-xs">
                <Eyebrow>Horas Líquidas ({periodDays === "all" ? "Total" : `${periodDays}d`})</Eyebrow>
                <p className="mt-1.5 font-heading text-2xl font-extrabold text-ink tabular-nums">
                  {formatDuration(periodAnalytics?.effectiveSeconds ?? summary.lastSevenDays.effectiveSeconds)}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {periodAnalytics?.sessionsCount ?? summary.completedSessions} sessões · Eficiência: <strong className="text-ink">{periodAnalytics?.efficiencyPercent ?? 100}%</strong>
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-4 shadow-xs">
                <Eyebrow>Questões Resolvidas</Eyebrow>
                <p className="mt-1.5 font-heading text-2xl font-extrabold text-ink tabular-nums">
                  {totalGraded}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">{totalCorrect} acertos</span> · <span className="font-semibold text-red-600 dark:text-red-400">{totalWrong} erros</span>
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-4 shadow-xs">
                <Eyebrow>Taxa de Acerto</Eyebrow>
                <p className={`mt-1.5 font-heading text-2xl font-extrabold tabular-nums ${accuracyColor}`}>
                  {accuracy === null ? "—" : `${accuracy}%`}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {accuracy === null ? "Resolva questões para calcular" : accuracy >= 80 ? "Excelente desempenho" : accuracy >= 70 ? "Bom nível" : "Foco nos pontos fracos"}
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-4 shadow-xs">
                <Eyebrow>Sequência</Eyebrow>
                <p className="mt-1.5 font-heading text-2xl font-extrabold text-ink tabular-nums">
                  {summary.streak.currentPlannedDays} {summary.streak.currentPlannedDays === 1 ? "dia" : "dias"}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  Recorde: {summary.streak.longestPlannedDays} {summary.streak.longestPlannedDays === 1 ? "dia" : "dias"} · {summary.lastSevenDays.completedReviews} revisões/sem
                </p>
              </div>
            </section>

            {progressTab === "overview" && (
            <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-line bg-card p-5 shadow-xs" aria-labelledby="weekly-summary-title">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <Eyebrow>Constância semanal</Eyebrow>
                  <h3 id="weekly-summary-title" className="mt-1 font-heading text-base font-bold text-ink">Últimos 7 dias</h3>
                </div>
                <span className="text-xs text-muted">
                  {summary.lastSevenDays.completedReviews} revisões na semana
                </span>
              </div>
              <div className="mt-4 grid grid-cols-7 items-end gap-2" role="img" aria-label="Gráfico de barras de horas estudadas nos últimos 7 dias">
                {bars.map((bar) => {
                  const pct = bar.seconds > 0 ? Math.max(8, Math.round((bar.seconds / maxBarSeconds) * 100)) : 3;
                  return (
                    <div key={bar.key} className="grid justify-items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold text-muted tabular-nums">
                        {bar.seconds > 0 ? `${Math.round(bar.seconds / 60)}m` : "0m"}
                      </span>
                      <div className="flex h-24 w-full max-w-10 items-end rounded-lg bg-paper-deep p-1">
                        <div
                          className={`w-full rounded-md transition-all duration-300 ${bar.isToday ? "bg-blue-500" : bar.seconds > 0 ? "bg-blue-600/70" : "bg-line"}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className={`font-mono text-[10px] ${bar.isToday ? "font-bold text-blue-600" : "text-muted"}`}>
                        {bar.isToday ? "Hoje" : bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-card p-5 shadow-xs" aria-labelledby="heatmap-title">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Eyebrow>Mapa de calor</Eyebrow>
                  <h3 id="heatmap-title" className="mt-1 font-heading text-base font-bold text-ink">Últimas 16 semanas</h3>
                </div>
                <span className="text-xs text-muted">
                  <strong className="text-ink">{activeDaysCount}</strong> dias estudados
                </span>
              </div>
              <div
                className="mt-4 grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1"
                role="img"
                aria-label={`Mapa de calor das últimas 16 semanas: ${activeDaysCount} dias estudados, sequência atual de ${summary.streak.currentPlannedDays} dias`}
              >
                {heatmapDays.map((day) => {
                  const tone =
                    day.secs === 0
                      ? "bg-paper-deep"
                      : day.secs < 1800
                        ? "bg-emerald-500/30"
                        : day.secs < 3600
                          ? "bg-emerald-500/55"
                          : day.secs < 7200
                            ? "bg-emerald-500/80"
                            : "bg-emerald-500";
                  return (
                    <span
                      key={day.key}
                      title={`${day.key}: ${Math.round(day.secs / 60)} min`}
                      className={`size-3.5 rounded-[3px] ${tone}`}
                    />
                  );
                })}
              </div>
            </section>
            </div>
            )}

            {progressTab === "overview" && periodAnalytics && (
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Distribuição por tipo de estudo */}
                <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <Eyebrow>Distribuição ({periodDays === "all" ? "Total" : `${periodDays} dias`})</Eyebrow>
                      <h3 className="mt-1 font-heading text-base font-bold text-ink">Por tipo de estudo</h3>
                    </div>
                    <span className="text-xs text-muted">
                      {periodAnalytics.pagesRead > 0 ? `${periodAnalytics.pagesRead} págs` : ""}
                      {periodAnalytics.pagesRead > 0 && periodAnalytics.videoLessonsCount > 0 ? " · " : ""}
                      {periodAnalytics.videoLessonsCount > 0 ? `${periodAnalytics.videoLessonsCount} aulas` : ""}
                    </span>
                  </div>
                  {periodAnalytics.byCategory.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                      Conclua sessões categorizadas (Teoria, Questões, Revisão, Lei seca) para ver a distribuição.
                    </p>
                  ) : (
                    <div className="mt-4 grid gap-2.5">
                      {periodAnalytics.byCategory.map((cat) => (
                        <div key={cat.category} className="grid gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-ink">{cat.category}</span>
                            <span className="font-mono text-muted tabular-nums">
                              {formatDuration(cat.effectiveSeconds)} ({cat.percent}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-paper-deep">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all duration-300"
                              style={{ width: `${Math.max(4, cat.percent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Metas semanal e mensal */}
                <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
                  <Eyebrow>Metas de horas</Eyebrow>
                  <h3 className="mt-1 font-heading text-base font-bold text-ink">Semanal e mensal</h3>
                  <div className="mt-4 grid gap-4">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">Meta semanal</span>
                        <span className="font-mono font-bold text-ink tabular-nums">
                          {formatDuration(summary.lastSevenDays.effectiveSeconds)} / {Math.round(periodAnalytics.weeklyGoalMinutes / 60)}h (
                          {Math.min(100, Math.round((summary.lastSevenDays.effectiveSeconds / Math.max(60, periodAnalytics.weeklyGoalMinutes * 60)) * 100))}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-paper-deep">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round((summary.lastSevenDays.effectiveSeconds / Math.max(60, periodAnalytics.weeklyGoalMinutes * 60)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">Meta mensal</span>
                        <span className="font-mono font-bold text-ink tabular-nums">
                          {formatDuration(periodAnalytics.currentMonthEffectiveSeconds)} / {Math.round(periodAnalytics.monthlyGoalMinutes / 60)}h (
                          {Math.min(100, Math.round((periodAnalytics.currentMonthEffectiveSeconds / Math.max(60, periodAnalytics.monthlyGoalMinutes * 60)) * 100))}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-paper-deep">
                        <div
                          className="h-full rounded-full bg-blue-500 transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round((periodAnalytics.currentMonthEffectiveSeconds / Math.max(60, periodAnalytics.monthlyGoalMinutes * 60)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-muted">
                      Ajuste suas metas de horas em <strong>Hoje → Rotina semanal</strong>.
                    </p>
                  </div>
                </section>
              </div>
            )}
          </>
        );
      })()}

      {progressTab === "overview" && (
      <section className="rounded-2xl border border-line bg-card p-5 shadow-xs" aria-labelledby="question-performance-title">
        <div className="border-b border-line pb-3">
          <Eyebrow>Questões</Eyebrow>
          <h3 id="question-performance-title" className="mt-1 font-heading text-lg font-bold text-ink">Seu desempenho em questões</h3>
          <details className="mt-2 text-xs text-muted">
            <summary className="cursor-pointer font-medium">Como calculamos</summary>
            <p className="mt-2">
            {questionPerformance ? `Acumulado até ${questionPerformance.asOfDate}. ` : ""}
            Tentativas individuais usam data UTC e o resultado registrado na época; anuladas, respostas em branco e pendentes não entram nas taxas.
            </p>
          </details>
        </div>
        {isQuestionMetricsLoading ? (
          <p className="mt-4 text-sm text-muted" aria-live="polite">Carregando indicadores de questões...</p>
        ) : questionMetricsError ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-danger" role="alert">
            <span>{questionMetricsError}</span>
            <button type="button" className={buttonSecondaryClass} onClick={() => setRetryVersion((current) => current + 1)}>Tentar novamente</button>
          </div>
        ) : questionPerformance && (
          <>
            {hasQuestionActivity ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <QuestionMetric label="Questões novas" correct={questionPerformance.firstAttemptCorrect} total={questionPerformance.firstAttemptGraded} detail="Respondidas pela primeira vez" />
                <QuestionMetric label="Questões refeitas" correct={questionPerformance.repeatCorrect} total={questionPerformance.repeatGraded} detail="Respondidas mais de uma vez" />
                <QuestionMetric label="Outras plataformas" correct={questionPerformance.externalCorrect} total={questionPerformance.externalAnswered} detail={`${questionPerformance.externalBatches} registro(s) fora do app`} />
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-paper/60 p-4 text-sm text-muted">
                Responda questões em Questões ou registre respostas de outra plataforma para ver seu desempenho aqui.
              </p>
            )}
            {questionPerformance.subjects.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h4 className="text-sm font-bold text-ink">Desempenho por assunto</h4>
                <p className="mt-1 text-xs text-muted">Resultados originais acumulados até {questionPerformance.asOfDate}; uma questão vinculada a mais de um assunto aparece em cada um. Lotes externos não entram nesta tabela.</p>
                <ul className="mt-3 grid gap-2">
                  {[...questionPerformance.subjects]
                    .sort((a, b) => {
                      const rateA = a.firstAttemptGraded > 0 ? a.firstAttemptCorrect / a.firstAttemptGraded : 2;
                      const rateB = b.firstAttemptGraded > 0 ? b.firstAttemptCorrect / b.firstAttemptGraded : 2;
                      return rateA - rateB;
                    })
                    .map((subject) => {
                      const pct = subject.firstAttemptGraded > 0 ? Math.round((subject.firstAttemptCorrect / subject.firstAttemptGraded) * 100) : null;
                      const barColor =
                        pct === null
                          ? "bg-line"
                          : pct < 70
                            ? "bg-red-500"
                            : pct < 80
                              ? "bg-amber-500"
                              : "bg-emerald-500";
                      return (
                        <li key={subject.subjectId} className="grid gap-1.5 rounded-xl border border-line bg-paper/50 p-3 text-sm text-ink">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="truncate">{subject.subjectName}</strong>
                            <span className={`font-mono text-xs font-bold ${pct !== null && pct < 70 ? "text-red-600 dark:text-red-400" : pct !== null && pct < 80 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                              {pct === null ? "Sem nota" : `${pct}%`} · {subject.firstAttemptCorrect}/{subject.firstAttemptGraded}
                            </span>
                          </div>
                          {pct !== null && (
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-deep">
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                            </div>
                          )}
                          <p className="text-[11px] text-muted">
                            Chute/dúvida: {subject.firstCorrectUncertain} · Repetições: {subject.repeatCorrect}/{subject.repeatGraded}
                            {subject.firstAttemptGraded > 0 && subject.firstAttemptGraded < 10 ? " · Amostra pequena" : ""}
                          </p>
                        </li>
                      );
                    })}
                </ul>
              </div>
            )}
            {externalBatches.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h4 className="text-sm font-bold text-ink">Respostas de outras plataformas (até 20)</h4>
                <ul className="mt-2 grid gap-2">
                  {externalBatches.map((batch) => (
                    <li key={batch.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-line bg-paper/50 px-3 py-2 text-xs text-ink">
                      <span>{batch.studiedOn.split("-").reverse().join("/")} · {batch.preparationName}{batch.subjectName ? ` · ${batch.subjectName}` : ""}{batch.sourceName ? ` · ${batch.sourceName}` : ""}</span>
                      <strong>{batch.correctCount} / {batch.answeredCount} acertos</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
      )}

      {/* 2. XP level (optional gamification) */}
      {progressTab === "overview" && showGamification && (
      <div className="grid gap-5">
        {showGamification && (
          <section className="rounded-2xl border border-line bg-card p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
              <div>
                <Eyebrow>Sistema de Recompensas</Eyebrow>
                <h3 className="font-heading text-lg font-bold text-ink">Nível de Experiência</h3>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl bg-orange-500/10 border border-orange-500/30 px-3 py-1 text-xs font-extrabold text-orange-600 dark:text-orange-400">
                <span>Nível {levelInfo.level}</span>
                <FiStar className="size-3.5" aria-hidden="true" />
              </div>
            </div>

            <div className="mt-2">
              <div className="flex items-baseline justify-between">
                <p className="font-heading text-xl font-extrabold text-ink">
                  {levelInfo.title}
                </p>
                <span className="font-mono text-xs font-bold text-muted tabular-nums">
                  {levelInfo.currentXpInLevel} / {levelInfo.xpRequiredForNextLevel} XP
                </span>
              </div>

              {/* Visual XP Progress Bar */}
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-paper-deep border border-line">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-500 ease-out"
                  style={{ width: `${levelInfo.percent}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-muted font-medium">
                <span>{levelInfo.percent}% concluído para o Nível {levelInfo.level + 1}</span>
                <span className="text-orange-600 dark:text-orange-400 font-bold">
                  +{levelInfo.xpRequiredForNextLevel - levelInfo.currentXpInLevel} XP para avançar
                </span>
              </div>
            </div>
          </div>

          </section>
        )}

        {showGamification && (
          <GamificationMilestonesPanel
            overview={gamificationOverview}
            isLoading={isGamificationLoading}
            error={gamificationError}
          />
        )}

      </div>
      )}

      {/* 3. Recent activity by subject */}
      {progressTab === "overview" && (
      <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <div>
            <Eyebrow>Atividade Registrada</Eyebrow>
            <h3 className="font-heading text-lg font-bold text-ink">Tempo por matéria</h3>
          </div>
          <span className="text-xs font-semibold text-muted">Somente histórico recente</span>
        </div>

        {subjectActivity.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {subjectActivity.map((activity) => (
              <div key={activity.name} className="rounded-xl border border-line bg-paper/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="truncate text-xs font-bold text-ink">{activity.name}</h4>
                  <span className="font-mono text-xs font-extrabold text-blue-600 tabular-nums">
                    {formatDuration(activity.effectiveSeconds)}
                  </span>
                </div>
                <p className="mt-2 text-[10px] font-medium text-muted">
                  {activity.sessions} {activity.sessions === 1 ? "sessão registrada" : "sessões registradas"}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line bg-paper p-8 text-center text-xs text-muted">
            <p className="font-semibold text-ink">Ainda não há atividade por disciplina.</p>
            <p className="mt-1">Conclua uma sessão na tela Hoje para formar este resumo.</p>
          </div>
        )}
      </section>
      )}

      {/* 5. History of Recent Sessions */}
      {progressTab === "history" && (
      <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <Eyebrow>Histórico de Sessões</Eyebrow>
            <h3 className="font-heading text-lg font-bold text-ink">Histórico de estudos</h3>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted">
              {summary.recentSessions.length} {summary.recentSessions.length === 1 ? "sessão registrada" : "sessões registradas"}
            </span>
          </div>
        </div>

        {summary.recentSessions.length > 0 ? (
          <div className="mt-4 grid gap-3">
            {summary.recentSessions.map((session) => (
              <div
                key={session.sessionId}
                className="grid gap-4 rounded-2xl border border-line bg-paper/70 p-4 transition-all duration-150 ease-out hover:border-blue-500/30 hover:bg-paper shadow-xs sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 font-bold text-xs border border-blue-500/20">
                    <FiCheck className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="truncate font-bold text-xs text-ink">{session.taskTitle}</h4>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {session.subjectName || "Geral"} · {formatHistoryDate(session.endedAt, timezone)} · {session.origin === "manual" ? "registro manual" : "cronômetro"}
                    </p>
                    {session.durationCorrectionCount > 0 ? (
                      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Duração corrigida {session.durationCorrectionCount}x
                        {session.lastDurationCorrectionAt ? ` · ${formatHistoryDate(session.lastDurationCorrectionAt, timezone)}` : ""}
                      </p>
                    ) : null}
                    {(session.summaryMarkdown || session.difficulty || session.nextSteps) && (
                      <details className="mt-2 text-[11px]">
                        <summary className="cursor-pointer font-semibold text-blue-700 dark:text-blue-300">
                          Ver registro da sessão
                        </summary>
                        <div className="mt-2 grid gap-2 rounded-lg border border-line bg-card p-3 text-muted">
                          {session.difficulty && (
                            <p><strong className="text-ink">Dificuldade:</strong> {formatSessionDifficulty(session.difficulty)}</p>
                          )}
                          {session.summaryMarkdown && (
                            <div>
                              <p className="font-semibold text-ink">Resumo</p>
                              <p className="mt-1 whitespace-pre-wrap">{session.summaryMarkdown}</p>
                            </div>
                          )}
                          {session.nextSteps && (
                            <div>
                              <p className="font-semibold text-ink">Próximos passos</p>
                              <p className="mt-1 whitespace-pre-wrap">{session.nextSteps}</p>
                            </div>
                          )}
                        </div>
                      </details>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs font-semibold">
                  <span className="font-mono text-muted tabular-nums bg-paper-deep px-2.5 py-1 rounded-lg border border-line">
                    {formatDuration(session.effectiveSeconds)}
                  </span>
                  {showGamification && (
                    <span className="rounded-full bg-orange-500/20 px-2.5 py-1 text-[11px] font-extrabold text-orange-600 dark:text-orange-400 border border-orange-500/30">
                      +{session.xpGranted} XP
                    </span>
                  )}
                  <button
                    type="button"
                    className={`${buttonQuietClass} px-2.5 py-1 text-[11px]`}
                    onClick={() => startDurationCorrection(session)}
                    disabled={isSavingCorrection}
                  >
                    Corrigir duração
                  </button>
                </div>
                {editingSessionId === session.sessionId ? (
                  <div className="grid gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 sm:col-span-2 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-end">
                    <label className={fieldClass} htmlFor={`correction-minutes-${session.sessionId}`}>
                      Duração (minutos)
                      <input
                        id={`correction-minutes-${session.sessionId}`}
                        className={inputClass}
                        type="number"
                        min="0"
                        max="10080"
                        step="1"
                        value={correctionMinutes}
                        onChange={(event) => setCorrectionMinutes(event.target.value)}
                        disabled={isSavingCorrection}
                      />
                    </label>
                    <label className={fieldClass} htmlFor={`correction-reason-${session.sessionId}`}>
                      Motivo da correção
                      <input
                        id={`correction-reason-${session.sessionId}`}
                        className={inputClass}
                        value={correctionReason}
                        onChange={(event) => setCorrectionReason(event.target.value)}
                        placeholder="Ex.: cronômetro ficou aberto"
                        disabled={isSavingCorrection}
                      />
                    </label>
                    <div className="flex gap-2 sm:justify-end">
                      <button type="button" className={buttonQuietClass} onClick={() => setEditingSessionId(null)} disabled={isSavingCorrection}>
                        Cancelar
                      </button>
                      <button type="button" className={buttonSecondaryClass} onClick={() => handleCorrectDuration(session)} disabled={isSavingCorrection}>
                        {isSavingCorrection ? "Salvando..." : "Confirmar"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-line bg-paper p-8 text-center text-xs text-muted">
            <p className="font-semibold text-ink">Nenhuma sessão registrada ainda.</p>
            <p className="mt-1">Inicie e conclua sua primeira tarefa na tela "Hoje" para acumular horas e XP.</p>
            <button type="button" className={`${buttonPrimaryClass} mt-4 text-xs`} onClick={onOpenToday}>
              Ir para Hoje
            </button>
          </div>
        )}
      </section>
      )}
    </div>
  );
}

function ProgressState({
  message,
  isError = false,
  onRetry,
}: {
  message: string;
  isError?: boolean;
  onRetry?: () => void;
}) {
  return (
    <section
      className={`grid min-h-[300px] content-center justify-items-start rounded-2xl border p-6 lg:p-8 ${
        isError ? "border-red-500/30 bg-red-500/10 text-red-600" : "border-line bg-card shadow-xs text-muted"
      }`}
      aria-live="polite"
    >
      <Eyebrow>{isError ? "Erro" : "Carregando"}</Eyebrow>
      <p className="mt-3 text-sm leading-relaxed max-w-md">{message}</p>
      {isError && onRetry && (
        <button className={`${buttonSecondaryClass} mt-4 text-xs`} type="button" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </section>
  );
}

function QuestionMetric({ label, correct, total, detail }: {
  label: string;
  correct: number;
  total: number;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-paper/60 p-4">
      <p className="text-xs font-bold text-ink">{label}</p>
      <p className="mt-2 font-heading text-xl font-extrabold text-blue-600">
        {total > 0 ? `${Math.round(correct * 100 / total)}%` : "Sem amostra"}
      </p>
      <p className="mt-1 text-xs text-muted">{correct} acertos / {total} respondidas avaliadas</p>
      <p className="mt-1 text-[11px] text-muted">{detail}</p>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
  }
  return `${minutes} min`;
}

function formatSessionDifficulty(difficulty: "easy" | "normal" | "hard"): string {
  if (difficulty === "easy") return "Fácil";
  if (difficulty === "hard") return "Difícil";
  return "Regular";
}

function formatHistoryDate(value: string, timezone: string): string {
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: displayTimezone(timezone),
  }).format(date);
}
