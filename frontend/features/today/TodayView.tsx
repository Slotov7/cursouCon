import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { FiCalendar, FiCheck, FiChevronDown, FiPause, FiPlay, FiSliders, FiVolume2, FiVolumeX } from "react-icons/fi";
import { toast } from "sonner";
import {
  acceptStudyCycleAction,
  createPreparation,
  finishStudySession,
  getDesktopErrorMessage,
  getMaterials,
  getStudyProgressWithPeriod,
  getStudyRoutine,
  httpRequest,
  openMaterial,
  pauseStudySession,
  rescheduleStudyTask,
  resumeStudySession,
  saveStudyRoutine,
  saveStudySessionReflection,
  skipStudyTask,
  startStudySession,
} from "../../shared/api";
import type {
  DailyPlan,
  MaterialSummary,
  StudySessionDifficulty,
  StudyPlan,
  StudySessionSummary,
  StudyCycleSuggestion,
  StudyTaskSummary,
  StudyTaskStatus,
} from "../../shared/desktop/contracts";
import {
  notifyPomodoroPhaseCompleted,
  preparePomodoroNotifications,
} from "./pomodoroNotification";
import type {
  PersistentPomodoroState,
  PomodoroPhase,
  PomodoroSettings,
} from "./usePersistentPomodoro";
import { ReviewQueue } from "./ReviewQueue";
import { StudyReviewHub } from "./StudyReviewHub";
import { StudyRecommendation } from "./StudyRecommendation";
import { ExamPriority } from "./ExamPriority";
import { WeeklyRoutinePanel } from "./WeeklyRoutinePanel";
import {
  getPendingRoutineItemsForDate,
  getWeekdayFromIsoDate,
  WEEKDAY_FULL,
  type WeeklyRoutineItem,
} from "./weeklyRoutine";
import {
  nextCalendarDate,
  proposeStudyDayAdjustment,
  type StudyDayAdjustmentProposal,
} from "./studyDayAdjustment";
import { NotesPanel } from "../materials/NotesPanel";
import { dateKeyForTimezone } from "../../shared/date";
import {
  buttonLightClass,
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

type TodayViewProps = {
  timezone: string;
  plan: StudyPlan | null;
  dailyPlan: DailyPlan | null;
  isLoading: boolean;
  error: string | null;
  onOpenPlan: (step?: "preparation" | "subject" | "task") => void;
  onDataChanged: () => void;
  onOpenCards: () => void;
  onOpenQuestions: () => void;
  onOpenSubjectQuestions: (subjectId: string) => void;
  pomodoro: PersistentPomodoroState;
};

const PdfReader = lazy(() => import("../materials/PdfReader").then(({ PdfReader: Reader }) => ({ default: Reader })));

export function TodayView({
  timezone,
  plan,
  dailyPlan,
  isLoading,
  error,
  onOpenPlan,
  onDataChanged,
  onOpenCards,
  onOpenQuestions,
  onOpenSubjectQuestions,
  pomodoro,
}: TodayViewProps) {
  const setActionError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setActionMessage = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [isAcceptingCycleAction, setIsAcceptingCycleAction] = useState(false);
  const [reviewOn, setReviewOn] = useState("");
  const [sessionSummaryMarkdown, setSessionSummaryMarkdown] = useState("");
  const [sessionDifficulty, setSessionDifficulty] = useState<StudySessionDifficulty | null>(null);
  const [sessionNextSteps, setSessionNextSteps] = useState("");
  const [recoveryMinutes, setRecoveryMinutes] = useState("");
  const [isAdjustmentOpen, setIsAdjustmentOpen] = useState(false);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [adjustmentMinutes, setAdjustmentMinutes] = useState("60");
  const [adjustmentDate, setAdjustmentDate] = useState("");
  const [adjustmentProposal, setAdjustmentProposal] = useState<StudyDayAdjustmentProposal | null>(null);
  const [isApplyingAdjustment, setIsApplyingAdjustment] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const {
    settings: pomodoroSettings,
    setSettings: setPomodoroSettings,
    phase: pomodoroPhase,
    setPhase: setPomodoroPhase,
    secondsLeft: pomodoroSecondsLeft,
    setSecondsLeft: setPomodoroSecondsLeft,
    running: pomodoroRunning,
    setRunning: setPomodoroRunning,
    linkedToSession: pomodoroLinkedToSession,
    setLinkedToSession: setPomodoroLinkedToSession,
    muted: pomodoroMuted,
    setMuted: setPomodoroMuted,
    completedFocusCount: pomodoroCompletedFocusCount,
    setCompletedFocusCount: setPomodoroCompletedFocusCount,
    message: pomodoroMessage,
    setMessage: setPomodoroMessage,
    pausedSeconds,
    sessionCategory,
    setSessionCategory,
    sessionStopPoint,
    setSessionStopPoint,
  } = pomodoro;
  const [isPomodoroTransitioning, setIsPomodoroTransitioning] = useState(false);
  const [contextTaskId, setContextTaskId] = useState<string | null>(null);
  const [contextNoteDirty, setContextNoteDirty] = useState(false);
  const [contextMaterials, setContextMaterials] = useState<MaterialSummary[]>([]);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const primaryPreparation = plan?.preparations.find((prep) => prep.isPrimary);
  const openTaskPlanner = () => {
    onOpenPlan("task");
  };
  const activeSession = dailyPlan?.activeSession ?? null;
  const cycleSuggestion = dailyPlan?.cycleSuggestion ?? null;
  const pendingSyncedStatusRef = useRef<"active" | "paused" | null>(null);

  useEffect(() => {
    pendingSyncedStatusRef.current = null;
    setConfirmingFinish(false);
  }, [activeSession?.id]);

  useEffect(() => {
    setReviewOn("");
    setSessionSummaryMarkdown(activeSession?.summaryMarkdown ?? "");
    setSessionDifficulty(activeSession?.difficulty ?? null);
    setSessionNextSteps(activeSession?.nextSteps ?? "");
  }, [activeSession?.id]);

  useEffect(() => {
    setRecoveryMinutes(
      activeSession?.status === "interrupted"
        ? Math.ceil((activeSession.effectiveSeconds ?? 0) / 60).toString()
        : "",
    );
  }, [activeSession?.id, activeSession?.status, activeSession?.effectiveSeconds]);

  const tasksToRender = dailyPlan?.tasks ?? [];
  const todayIsoDate = dailyPlan?.date ?? dateKeyForTimezone(timezone);
  const todayWeekday = getWeekdayFromIsoDate(todayIsoDate);
  const [weeklyRoutine, setWeeklyRoutine] = useState<WeeklyRoutineItem[]>([]);
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState(1200);
  const [monthlyGoalMinutes, setMonthlyGoalMinutes] = useState(4800);
  const [reviewIntervalsDays, setReviewIntervalsDays] = useState<number[]>([1, 7, 30]);
  const [weeklyStudiedSeconds, setWeeklyStudiedSeconds] = useState<number | null>(null);
  const [autoScheduleReviews, setAutoScheduleReviews] = useState(true);
  const [sessionPagesRead, setSessionPagesRead] = useState("");
  const [sessionVideoLessons, setSessionVideoLessons] = useState("");
  const [isRoutineOpen, setIsRoutineOpen] = useState(false);
  const [isPomodoroSettingsOpen, setIsPomodoroSettingsOpen] = useState(false);
  const [quickSubjectId, setQuickSubjectId] = useState<string>("");
  const [quickTopic, setQuickTopic] = useState("");
  const [quickMinutes, setQuickMinutes] = useState("45");
  const [isQuickStarting, setIsQuickStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getStudyRoutine().catch(() => null),
      getStudyProgressWithPeriod(todayIsoDate, 7).catch(() => null),
    ]).then(([routineData, progressData]) => {
      if (cancelled) return;
      if (routineData) {
        setWeeklyRoutine(routineData.items);
        setWeeklyGoalMinutes(routineData.weeklyGoalMinutes);
        setMonthlyGoalMinutes(routineData.monthlyGoalMinutes);
        setReviewIntervalsDays(routineData.reviewIntervalsDays);
      }
      if (progressData) {
        setWeeklyStudiedSeconds(progressData.lastSevenDays.effectiveSeconds);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [todayIsoDate, tasksToRender.length]);

  const planSubjects = plan?.subjects ?? [];
  const pendingRoutineItems = getPendingRoutineItemsForDate(weeklyRoutine, todayIsoDate, tasksToRender);

  const handleAddRoutineItems = (newItems: WeeklyRoutineItem[]) => {
    setWeeklyRoutine((prev) => {
      const next = [...prev, ...newItems];
      void saveStudyRoutine({ items: next }).catch(() => undefined);
      return next;
    });
  };

  const handleRemoveRoutineItem = (id: string) => {
    setWeeklyRoutine((prev) => {
      const next = prev.filter((item) => item.id !== id);
      void saveStudyRoutine({ items: next }).catch(() => undefined);
      return next;
    });
  };

  const handleSaveGoalsAndReviews = (next: {
    weeklyGoalMinutes: number;
    monthlyGoalMinutes: number;
    reviewIntervalsDays: number[];
  }) => {
    setWeeklyGoalMinutes(next.weeklyGoalMinutes);
    setMonthlyGoalMinutes(next.monthlyGoalMinutes);
    setReviewIntervalsDays(next.reviewIntervalsDays);
    void saveStudyRoutine(next).catch(() => undefined);
  };

  const startInstantStudy = async (params: {
    title: string;
    subjectId: string | null;
    plannedMinutes: number;
  }) => {
    if (isQuickStarting || activeSession) return;
    setIsQuickStarting(true);
    setActionError(null);
    setActionMessage(null);
    try {
      let prepId =
        plan?.preparations.find((p) => p.isPrimary)?.id ??
        plan?.preparations[0]?.id ??
        null;
      if (!prepId) {
        const createdPrep = await createPreparation({
          name: "Meu Plano de Estudos",
          organization: null,
          role: null,
          board: null,
          examDate: null,
          makePrimary: true,
        });
        prepId = createdPrep.id;
      }
      const createdTask = await httpRequest<StudyTaskSummary>("/api/studies/tasks", {
        method: "POST",
        body: JSON.stringify({
          preparationId: prepId,
          subjectId: params.subjectId,
          title: params.title,
          scheduledFor: todayIsoDate,
          plannedMinutes: Math.min(480, Math.max(5, Math.round(params.plannedMinutes))),
        }),
      });
      await startStudySession({ taskId: createdTask.id });
      setQuickTopic("");
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setIsQuickStarting(false);
    }
  };
  const activeTask =
    (activeSession ? dailyPlan?.activeTask : null) ??
    tasksToRender.find((task) => task.status === "pending" || task.status === "partial") ??
    null;
  const contextTask = tasksToRender.find((task) => task.id === contextTaskId) ??
    (dailyPlan?.activeTask?.id === contextTaskId ? dailyPlan.activeTask : null);
  const contextMaterial = contextMaterials.find((material) => material.id === contextTask?.materialId);

  useEffect(() => {
    if (!contextTaskId) return;
    let cancelled = false;
    setContextLoading(true);
    setContextError(null);
    void getMaterials()
      .then((materials) => {
        if (!cancelled) setContextMaterials(materials);
      })
      .catch((operationError: unknown) => {
        if (!cancelled) setContextError(getDesktopErrorMessage(operationError));
      })
      .finally(() => {
        if (!cancelled) setContextLoading(false);
      });
    return () => { cancelled = true; };
  }, [contextTaskId]);

  useEffect(() => {
    if (contextTaskId) document.getElementById("task-study-context")?.focus();
  }, [contextTaskId]);

  const confirmDiscardContextNote = () =>
    !contextNoteDirty || window.confirm("Descartar as alterações não salvas da anotação deste estudo?");

  const handleCloseContext = () => {
    if (!confirmDiscardContextNote()) return;
    setContextTaskId(null);
  };

  const handleOpenContext = (task: StudyTaskSummary) => {
    if (contextTaskId === task.id) return;
    if (contextTaskId && !confirmDiscardContextNote()) return;
    setContextTaskId(task.id);
  };

  useEffect(() => {
    setAdjustmentProposal(null);
    if (activeSession) {
      setIsAdjustmentOpen(false);
    }
  }, [activeSession?.id, dailyPlan?.tasks]);

  const handleOpenExternalMaterial = async (materialId: string) => {
    setContextError(null);
    try {
      await openMaterial({ materialId });
    } catch (operationError: unknown) {
      setContextError(getDesktopErrorMessage(operationError));
    }
  };
  const completedTaskCount = tasksToRender.filter((task) => task.status === "completed").length;
  const plannedMinutes = tasksToRender.reduce((total, task) => total + task.plannedMinutes, 0);
  const taskProgressPercent =
    tasksToRender.length > 0 ? Math.round((completedTaskCount / tasksToRender.length) * 100) : 0;

  useEffect(() => {
    if (!activeSession || activeSession.status !== "active") return;
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [activeSession?.id, activeSession?.status]);

  useEffect(() => {
    if (!pomodoroLinkedToSession) {
      pendingSyncedStatusRef.current = null;
      return;
    }
    if (isPomodoroTransitioning) return;
    if (!activeSession) {
      pendingSyncedStatusRef.current = null;
      setPomodoroLinkedToSession(false);
      return;
    }
    if (pendingSyncedStatusRef.current !== null) {
      if (activeSession.status === pendingSyncedStatusRef.current) {
        pendingSyncedStatusRef.current = null;
      } else {
        return;
      }
    }
    const expectedStatus = pomodoroPhase === "focus" ? "active" : "paused";
    if (activeSession.status !== expectedStatus) setPomodoroRunning(false);
  }, [
    activeSession?.id,
    activeSession?.status,
    isPomodoroTransitioning,
    pomodoroLinkedToSession,
    pomodoroMuted,
    pomodoroPhase,
  ]);

  useEffect(() => {
    if (
      !pomodoroRunning ||
      pomodoroSecondsLeft > 0 ||
      isPomodoroTransitioning
    ) {
      return;
    }

    setIsPomodoroTransitioning(true);
    const transitionPhase = async () => {
      if (pomodoroPhase === "focus") {
        if (pomodoroLinkedToSession && activeSession?.status !== "active") {
          setPomodoroRunning(false);
          setPomodoroSecondsLeft(1);
          setPomodoroMessage("Retome a sessão para continuar o foco sincronizado.");
          setIsPomodoroTransitioning(false);
          return;
        }
        if (pomodoroLinkedToSession && activeSession?.status === "active") {
          try {
            await pauseStudySession({
              sessionId: activeSession.id,
              effectiveSeconds: getElapsedSeconds(activeSession, Date.now()),
            });
            pendingSyncedStatusRef.current = "paused";
            onDataChanged();
          } catch (operationError: unknown) {
            setPomodoroRunning(false);
            setPomodoroSecondsLeft(1);
            setActionError(getDesktopErrorMessage(operationError));
            setIsPomodoroTransitioning(false);
            return;
          }
        }
        const completedFocusCount = pomodoroCompletedFocusCount + 1;
        const nextPhase: PomodoroPhase =
          completedFocusCount % 4 === 0 ? "long_break" : "short_break";
        setPomodoroCompletedFocusCount(completedFocusCount);
        setPomodoroPhase(nextPhase);
        setPomodoroSecondsLeft(getPomodoroPhaseSeconds(nextPhase, pomodoroSettings));
        setPomodoroMessage(
          nextPhase === "long_break"
            ? "Foco concluído. Começou o intervalo longo."
            : "Foco concluído. Começou o intervalo curto.",
        );
        if (!pomodoroMuted) {
          notifyPomodoroPhaseCompleted(
            "Foco concluído",
            nextPhase === "long_break"
              ? "Hora do intervalo longo."
              : "Hora do intervalo curto.",
          );
        }
      } else {
        if (pomodoroLinkedToSession && activeSession?.status !== "paused") {
          setPomodoroRunning(false);
          setPomodoroSecondsLeft(1);
          setPomodoroMessage("Pause a sessão para continuar o intervalo sincronizado.");
          setIsPomodoroTransitioning(false);
          return;
        }
        if (pomodoroLinkedToSession && activeSession?.status === "paused") {
          try {
            await resumeStudySession({ sessionId: activeSession.id });
            pendingSyncedStatusRef.current = "active";
            onDataChanged();
          } catch (operationError: unknown) {
            setPomodoroRunning(false);
            setPomodoroSecondsLeft(1);
            setActionError(getDesktopErrorMessage(operationError));
            setIsPomodoroTransitioning(false);
            return;
          }
        }
        setPomodoroPhase("focus");
        setPomodoroSecondsLeft(pomodoroSettings.focusMinutes * 60);
        setPomodoroMessage("Intervalo concluído. Começou um novo foco.");
        if (!pomodoroMuted) {
          notifyPomodoroPhaseCompleted(
            "Intervalo concluído",
            "O próximo bloco de foco começou.",
          );
        }
      }

      setIsPomodoroTransitioning(false);
    };

    void transitionPhase();
  }, [
    activeSession,
    isPomodoroTransitioning,
    onDataChanged,
    pomodoroCompletedFocusCount,
    pomodoroLinkedToSession,
    pomodoroMuted,
    pomodoroPhase,
    pomodoroRunning,
    pomodoroSecondsLeft,
    pomodoroSettings,
  ]);

  if (isLoading && !dailyPlan) {
    return (
      <div className="grid min-h-[360px] place-items-center rounded-2xl border border-line bg-card p-8 text-center">
        <div className="grid justify-items-center gap-3" aria-live="polite">
          <div className="size-8 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-muted">Carregando o plano de hoje...</p>
        </div>
      </div>
    );
  }

  const handleStart = async (task: StudyTaskSummary) => {
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(task.id);
    try {
      await startStudySession({ taskId: task.id });
      setActionMessage(`Sessão iniciada: ${task.title}. O cronômetro está contando em Hoje.`);
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleAcceptCycleAction = async () => {
    if (!cycleSuggestion || !dailyPlan) return;
    setActionError(null);
    setActionMessage(null);
    setIsAcceptingCycleAction(true);
    try {
      const result = await acceptStudyCycleAction({
        preparationId: cycleSuggestion.preparationId,
        cyclePosition: cycleSuggestion.cyclePosition,
        cycleStep: cycleSuggestion.cycleStep,
        scheduledFor: dailyPlan.date,
      });
      setActionMessage(`Estudo adicionado a Hoje: ${result.task.title}.`);
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setIsAcceptingCycleAction(false);
    }
  };

  const handlePause = async () => {
    if (!activeSession || activeSession.status !== "active") return;
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(activeSession.taskId);
    try {
      await pauseStudySession({
        sessionId: activeSession.id,
        effectiveSeconds: getElapsedSeconds(activeSession, Date.now()),
      });
      if (pomodoroLinkedToSession) setPomodoroRunning(false);
      setActionMessage("Sessão pausada. O tempo não acumulou.");
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
      onDataChanged();
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleResume = async () => {
    if (
      !activeSession ||
      (activeSession.status !== "paused" && activeSession.status !== "interrupted")
    ) return;
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(activeSession.taskId);
    try {
      await resumeStudySession({ sessionId: activeSession.id });
      setActionMessage(
        activeSession.status === "interrupted"
          ? "Sessão retomada. O trecho desde o último checkpoint foi descartado para revisão manual."
          : "Sessão retomada.",
      );
      if (pomodoroLinkedToSession && pomodoroPhase === "focus") {
        setPomodoroRunning(true);
      }
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleSaveSessionReflection = async () => {
    if (!activeSession) return;
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(activeSession.taskId);
    try {
      const saved = await saveStudySessionReflection({
        sessionId: activeSession.id,
        summaryMarkdown: sessionSummaryMarkdown.trim() ? sessionSummaryMarkdown : null,
        difficulty: sessionDifficulty,
        nextSteps: sessionNextSteps.trim() ? sessionNextSteps : null,
      });
      setSessionSummaryMarkdown(saved.summaryMarkdown ?? "");
      setSessionDifficulty(saved.difficulty);
      setSessionNextSteps(saved.nextSteps ?? "");
      setActionMessage("Resumo da sessão salvo.");
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleFinish = async (taskStatus: "completed" | "partial") => {
    if (!activeSession) return;
    let effectiveSeconds = getElapsedSeconds(activeSession, Date.now());
    if (activeSession.status === "interrupted") {
      const minimumMinutes = Math.ceil(activeSession.effectiveSeconds / 60);
      if (!recoveryMinutes.trim()) {
        setActionError(`Informe um tempo confirmado entre ${minimumMinutes} e 10.080 minutos.`);
        return;
      }
      const minutes = Number(recoveryMinutes);
      if (!Number.isInteger(minutes) || minutes < minimumMinutes || minutes > 10_080) {
        setActionError(`Informe um tempo confirmado entre ${minimumMinutes} e 10.080 minutos.`);
        return;
      }
      effectiveSeconds = minutes * 60;
    }
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(activeSession.taskId);
    try {
      const parsedPages = sessionPagesRead.trim() ? Math.max(0, Math.round(Number(sessionPagesRead))) : null;
      const parsedVideos = sessionVideoLessons.trim() ? Math.max(0, Math.round(Number(sessionVideoLessons))) : null;
      const result = await finishStudySession({
        sessionId: activeSession.id,
        effectiveSeconds,
        taskStatus,
        reviewOn: taskStatus === "completed" && reviewOn ? reviewOn : null,
        pausedSeconds,
        category: sessionCategory,
        stopPoint: sessionStopPoint.trim() ? sessionStopPoint.trim() : null,
        summaryMarkdown: sessionSummaryMarkdown.trim() ? sessionSummaryMarkdown : null,
        difficulty: sessionDifficulty,
        nextSteps: sessionNextSteps.trim() ? sessionNextSteps : null,
        ...(taskStatus === "completed" && !reviewOn && autoScheduleReviews ? { autoScheduleReviews: true } : {}),
        ...(parsedPages !== null && Number.isFinite(parsedPages) ? { pagesRead: parsedPages } : {}),
        ...(parsedVideos !== null && Number.isFinite(parsedVideos) ? { videoLessonsCount: parsedVideos } : {}),
      } as Parameters<typeof finishStudySession>[0]);
      const extResult = result as typeof result & { createdReviewsCount?: number };
      const finishMessage =
        result.xpGranted > 0
          ? `Sessão encerrada com sucesso! +${result.xpGranted} XP adicionados.`
          : "Sessão encerrada.";
      setActionMessage(
        extResult.createdReviewsCount && extResult.createdReviewsCount > 1
          ? `${finishMessage} ${extResult.createdReviewsCount} revisões automáticas (${reviewIntervalsDays.join("d · ")}d) agendadas.`
          : result.review
            ? `${finishMessage} Revisão de ${result.review.subjectName} agendada para ${formatReviewDate(result.review.dueDate)}.`
            : finishMessage,
      );
      setReviewOn("");
      setSessionPagesRead("");
      setSessionVideoLessons("");
      if (pomodoroLinkedToSession) {
        setPomodoroRunning(false);
        setPomodoroPhase("focus");
        setPomodoroSecondsLeft(pomodoroSettings.focusMinutes * 60);
        setPomodoroCompletedFocusCount(0);
      }
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
      onDataChanged();
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleSkip = async (task: StudyTaskSummary) => {
    setActionError(null);
    setActionMessage(null);
    setPendingTaskId(task.id);
    try {
      await skipStudyTask({ taskId: task.id });
      setActionMessage("Estudo pulado.");
      onDataChanged();
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleReschedule = async (task: StudyTaskSummary, scheduledFor: string): Promise<boolean> => {
    if (!scheduledFor) return false;
    setActionError(null);
    setPendingTaskId(task.id);
    try {
      await rescheduleStudyTask({ taskId: task.id, scheduledFor });
      setActionMessage("Estudo reagendado.");
      onDataChanged();
      return true;
    } catch (operationError: unknown) {
      setActionError(getDesktopErrorMessage(operationError));
      return false;
    } finally {
      setPendingTaskId(null);
    }
  };

  const openTimeAdjustment = () => {
    if (!dailyPlan) return;
    setAdjustmentDate(nextCalendarDate(dailyPlan.date));
    setAdjustmentMinutes("60");
    setAdjustmentProposal(null);
    setIsAdjustmentOpen(true);
  };

  const applyTimeAdjustment = async () => {
    if (!adjustmentProposal || !dailyPlan || isApplyingAdjustment) return;
    const earliestDate = nextCalendarDate(dailyPlan.date);
    if (adjustmentDate < earliestDate) {
      setActionError(`Escolha uma data a partir de ${formatReviewDate(earliestDate)}.`);
      return;
    }
    if (adjustmentProposal.rescheduledTasks.length === 0) {
      setActionMessage("O plano já cabe no tempo informado; nenhuma tarefa precisou ser reagendada.");
      setIsAdjustmentOpen(false);
      setAdjustmentProposal(null);
      return;
    }

    setActionError(null);
    setActionMessage(null);
    setIsApplyingAdjustment(true);
    let movedCount = 0;
    try {
      for (const task of adjustmentProposal.rescheduledTasks) {
        setPendingTaskId(task.id);
        await rescheduleStudyTask({ taskId: task.id, scheduledFor: adjustmentDate });
        movedCount += 1;
      }
      setActionMessage(
        `${movedCount} ${movedCount === 1 ? "estudo reagendado" : "estudos reagendados"} para ${formatReviewDate(adjustmentDate)}. Seu histórico foi preservado.`,
      );
      setIsAdjustmentOpen(false);
      setAdjustmentProposal(null);
    } catch (operationError: unknown) {
      const detail = getDesktopErrorMessage(operationError);
      setActionError(
        movedCount > 0
          ? `${movedCount} de ${adjustmentProposal.rescheduledTasks.length} estudos foram reagendados antes da falha. Confira o plano atualizado: ${detail}`
          : detail,
      );
      setAdjustmentProposal(null);
    } finally {
      setPendingTaskId(null);
      setIsApplyingAdjustment(false);
      onDataChanged();
    }
  };

  const handleStartPomodoro = () => {
    if (pomodoroLinkedToSession && activeSession) {
      const requiredStatus = pomodoroPhase === "focus" ? "active" : "paused";
      if (activeSession.status !== requiredStatus) {
        setPomodoroMessage(
          pomodoroPhase === "focus"
            ? "Inicie ou retome a sessão para sincronizar o foco."
            : "Pause a sessão para sincronizar o intervalo.",
        );
        return;
      }
    }
    if (pomodoroLinkedToSession && !activeSession) {
      setPomodoroMessage("Sem sessão ativa; desative a sincronização para usar livremente.");
      return;
    }
    if (pomodoroSecondsLeft === 0) {
      setPomodoroSecondsLeft(getPomodoroPhaseSeconds(pomodoroPhase, pomodoroSettings));
    }
    preparePomodoroNotifications();
    setPomodoroRunning(true);
    setPomodoroMessage(
      pomodoroPhase === "focus" ? "Foco iniciado." : "Intervalo retomado.",
    );
  };

  const handleResumePomodoro = () => {
    handleStartPomodoro();
  };

  const handlePausePomodoro = () => {
    if (!pomodoroRunning) return;
    if (pomodoroLinkedToSession && pomodoroPhase === "focus" && activeSession?.status === "active") {
      void handlePause();
      return;
    }
    setPomodoroRunning(false);
    setPomodoroMessage("Pomodoro pausado.");
  };

  const handleResetPomodoro = async () => {
    if (pomodoroLinkedToSession && pomodoroRunning && pomodoroPhase === "focus" && activeSession?.status === "active") {
      await handlePause();
    }
    setPomodoroRunning(false);
    setPomodoroPhase("focus");
    setPomodoroSecondsLeft(pomodoroSettings.focusMinutes * 60);
    setPomodoroCompletedFocusCount(0);
    setPomodoroMessage("Pomodoro reiniciado.");
  };

  const handlePomodoroSettingChange = (
    key: keyof PomodoroSettings,
    rawValue: number,
  ) => {
    const maxByKey: Record<keyof PomodoroSettings, number> = {
      focusMinutes: 360,
      shortBreakMinutes: 120,
      longBreakMinutes: 180,
    };
    const safeValue = Math.min(maxByKey[key], Math.max(1, Math.round(rawValue)));
    if (!Number.isFinite(safeValue)) return;
    const nextSettings = { ...pomodoroSettings, [key]: safeValue };
    setPomodoroSettings(nextSettings);
    if (!pomodoroRunning) {
      setPomodoroSecondsLeft(getPomodoroPhaseSeconds(pomodoroPhase, nextSettings));
    }
  };

  const isBusy = isLoading || pendingTaskId !== null || isAcceptingCycleAction;
  const pomodoroPhaseLabel = getPomodoroPhaseLabel(pomodoroPhase);

  return (
    <div className="grid gap-10 lg:gap-6">
      {error && (
        <div
          className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600"
          role="alert"
        >
          <span>{error}</span>
          <button className={buttonSecondaryClass} type="button" onClick={onDataChanged}>
            Tentar novamente
          </button>
        </div>
      )}

      {activeSession?.status === "interrupted" && (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 shadow-xs"
          role="alert"
          aria-labelledby="interrupted-banner-title"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-red-600">
              Sessão interrompida
            </p>
            <h2 id="interrupted-banner-title" className="mt-0.5 font-heading text-base font-bold text-ink">
              Uma sessão anterior foi encerrada sem aviso
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              O tempo desde o último checkpoint não foi somado. Retome descartando esse trecho ou confirme o tempo efetivo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={`${buttonPrimaryClass} text-xs`}
              type="button"
              onClick={() => void handleResume()}
              disabled={isBusy}
            >
              Retomar sessão
            </button>
            <button
              className={`${buttonSecondaryClass} text-xs`}
              type="button"
              onClick={() => document.getElementById("interrupted-session-review")?.focus()}
            >
              Revisar tempo
            </button>
          </div>
        </section>
      )}

      {/* 1. Hero Study Banner - Clean Typography & Tactile Glass Surface */}
      <section className="glass-hero relative overflow-hidden rounded-3xl p-5 text-white shadow-xl sm:p-6 lg:p-8 border border-white/12">
        <div className="relative z-10 grid gap-4 max-w-3xl">
          {/* Status Badge */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-300 backdrop-blur-xs">
              <span className={`size-2 rounded-full ${activeSession?.status === "active" ? "bg-orange-400 animate-pulse" : activeSession?.status === "paused" ? "bg-amber-400" : activeSession?.status === "interrupted" ? "bg-red-400" : "bg-emerald-400"}`} />
              {activeSession?.status === "paused"
                ? "Sessão Pausada"
                : activeSession?.status === "active"
                ? "Estudo em Andamento"
                : activeSession?.status === "interrupted"
                ? "Tempo Incerto para Revisar"
                : "Próxima ação"}
            </span>

            {primaryPreparation && (
              <span className="text-xs font-medium text-slate-300/80">
                Preparação: {primaryPreparation.name}
              </span>
            )}
            {(() => {
              if (!primaryPreparation?.examDate) return null;
              const todayMs = Date.parse(`${dateKeyForTimezone(timezone)}T00:00:00Z`);
              const examMs = Date.parse(`${primaryPreparation.examDate}T00:00:00Z`);
              if (Number.isNaN(todayMs) || Number.isNaN(examMs)) return null;
              const daysLeft = Math.ceil((examMs - todayMs) / 86_400_000);
              if (daysLeft < 0) return null;
              return (
                <span className="rounded-full border border-amber-400/35 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  {daysLeft === 0 ? "Prova hoje!" : `Atenção: faltam ${daysLeft} dia${daysLeft === 1 ? "" : "s"}`}
                </span>
              );
            })()}
          </div>

          {/* Main Title */}
          <div>
            <h2 className="font-heading text-2xl lg:text-3xl font-bold leading-tight tracking-tight text-white">
              {activeTask?.title || (cycleSuggestion ? `Próxima ação: ${cycleSuggestion.subjectName}` : "Seu estudo de hoje")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-200/85 max-w-2xl text-pretty">
              {activeTask
                ? activeTask.objective || "Seu próximo estudo está pronto. Comece quando quiser."
                : cycleSuggestion
                  ? "Este é o próximo estudo sugerido pelo ciclo. Adicione-o a Hoje quando quiser."
                  : "Agende o próximo estudo. Tema e duração bastam; edital, pesos e ciclo podem esperar."}
            </p>
          </div>

          {/* Live Timer Output with Tabular Figures + Paused counter + Category + Stop point */}
          {activeSession && (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-4 rounded-2xl border border-orange-500/30 bg-orange-500/15 px-5 py-3 backdrop-blur-xs shadow-inner">
                  <div className="grid">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-orange-300">Tempo Líquido</span>
                    <span className="font-mono tabular-nums text-3xl font-extrabold text-orange-400 tracking-tight">
                      {formatDurationClock(getElapsedSeconds(activeSession, now))}
                    </span>
                  </div>
                  {pausedSeconds > 0 && (
                    <div className="grid border-l border-white/15 pl-4">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">Pausado</span>
                      <span className="font-mono tabular-nums text-base font-bold text-slate-200">
                        {formatDurationClock(pausedSeconds)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/15 bg-white/5 px-3 py-2 text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 mr-1">Alarme:</span>
                  {[30, 60, 90, 120].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        void preparePomodoroNotifications();
                        setPomodoroSettings((prev) => ({ ...prev, focusMinutes: mins }));
                        setPomodoroPhase("focus");
                        setPomodoroSecondsLeft(mins * 60);
                        const label = mins === 30 ? "30m" : mins === 60 ? "1h" : mins === 90 ? "1h30" : "2h";
                        if (pomodoroLinkedToSession && activeSession.status !== "active") {
                          setPomodoroRunning(false);
                          setPomodoroMessage(`Alarme definido para ${label}. Retome a sessão para iniciar.`);
                        } else {
                          setPomodoroRunning(true);
                          setPomodoroMessage(`Alarme regressivo definido para ${label}.`);
                        }
                      }}
                      className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 font-mono text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
                    >
                      {mins === 30 ? "30m" : mins === 60 ? "1h" : mins === 90 ? "1h30" : "2h"}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label={pomodoroMuted ? "Ativar som do alarme" : "Silenciar som do alarme"}
                    aria-pressed={pomodoroMuted}
                    onClick={() => setPomodoroMuted((m) => !m)}
                    className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
                    title={pomodoroMuted ? "Ativar som" : "Silenciar som"}
                  >
                    {pomodoroMuted ? <FiVolumeX className="size-3.5" aria-hidden="true" /> : <FiVolume2 className="size-3.5" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/15 bg-white/5 p-1 text-[11px]" role="group" aria-label="Tipo de estudo">
                  {(["Teoria", "Questões", "Revisão", "Lei seca"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={sessionCategory === cat}
                      onClick={() => setSessionCategory(cat)}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                        sessionCategory === cat ? "bg-blue-600 text-white" : "text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Ponto de parada da sessão"
                  value={sessionStopPoint}
                  onChange={(event) => setSessionStopPoint(event.target.value)}
                  placeholder="Ponto de parada (ex.: Cap. 4, pág. 128)"
                  className="min-h-9 flex-1 min-w-52 rounded-xl border border-white/20 bg-white/10 px-3 text-xs text-white placeholder:text-slate-300/70 focus:border-blue-400 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  max={5000}
                  aria-label="Páginas lidas"
                  value={sessionPagesRead}
                  onChange={(event) => setSessionPagesRead(event.target.value)}
                  placeholder="Páginas"
                  className="min-h-9 w-24 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white placeholder:text-slate-300/70 focus:border-blue-400 focus:outline-none tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  max={200}
                  aria-label="Videoaulas assistidas"
                  value={sessionVideoLessons}
                  onChange={(event) => setSessionVideoLessons(event.target.value)}
                  placeholder="Aulas"
                  className="min-h-9 w-20 rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs text-white placeholder:text-slate-300/70 focus:border-blue-400 focus:outline-none tabular-nums"
                />
              </div>
              {activeTask?.subjectId && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoScheduleReviews}
                    onChange={(event) => setAutoScheduleReviews(event.target.checked)}
                    className="size-3.5 accent-blue-500"
                  />
                  <span>
                    Agendar revisões automáticas ao concluir ({reviewIntervalsDays.join("d · ")}d)
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Action Button Bar */}
          <div data-tour="today-hero-cta" className="flex flex-wrap items-center gap-3 pt-2">
            {activeSession?.status === "interrupted" ? null : activeSession?.status === "paused" ? (
              <>
                <button className={buttonPrimaryClass} type="button" onClick={() => void handleResume()} disabled={isBusy}>
                  <FiPlay className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Retomar Sessão</span>
                </button>
                {confirmingFinish ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-3 py-1.5">
                    <span className="text-xs font-semibold text-emerald-100">Concluir estudo?</span>
                    <button className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`} type="button" onClick={() => { setConfirmingFinish(false); void handleFinish("completed"); }} disabled={isBusy}>
                      Sim, concluir
                    </button>
                    <button className={`${buttonOutlineLightClass} min-h-8 px-2.5 py-1 text-xs`} type="button" onClick={() => setConfirmingFinish(false)} disabled={isBusy}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button className={buttonOutlineLightClass} type="button" onClick={() => setConfirmingFinish(true)} disabled={isBusy}>
                    <FiCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Concluir Sessão</span>
                  </button>
                )}
              </>
            ) : activeSession?.status === "active" ? (
              <>
                <button className={buttonOutlineLightClass} type="button" onClick={handlePause} disabled={isBusy}>
                  <FiPause className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Pausar</span>
                </button>
                {confirmingFinish ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-3 py-1.5">
                    <span className="text-xs font-semibold text-emerald-100">Concluir estudo agora?</span>
                    <button className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`} type="button" onClick={() => { setConfirmingFinish(false); void handleFinish("completed"); }} disabled={isBusy}>
                      Confirmar
                    </button>
                    <button className={`${buttonOutlineLightClass} min-h-8 px-2.5 py-1 text-xs`} type="button" onClick={() => setConfirmingFinish(false)} disabled={isBusy}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button className={buttonPrimaryClass} type="button" onClick={() => setConfirmingFinish(true)} disabled={isBusy}>
                    <FiCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Concluir Sessão</span>
                  </button>
                )}
              </>
            ) : activeTask ? (
                <button className={buttonPrimaryClass} type="button" onClick={() => handleStart(activeTask)} disabled={isBusy}>
                  <FiPlay className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Começar estudo · {activeTask.plannedMinutes} min</span>
                </button>
              ) : cycleSuggestion ? (
                <button className={buttonPrimaryClass} type="button" onClick={() => void handleAcceptCycleAction()} disabled={isBusy}>
                  {isBusy ? "Adicionando estudo..." : "Adicionar estudo de hoje"}
                </button>
              ) : (
                <button className={buttonPrimaryClass} type="button" onClick={openTaskPlanner} disabled={isBusy}>
                  Agendar estudo
                </button>
            )}

            {activeSession && activeSession.status !== "interrupted" && (
              <button className={buttonQuietClass} type="button" onClick={() => handleFinish("partial")} disabled={isBusy}>
                Encerrar sem concluir
              </button>
            )}
            {activeSession && activeTask && (activeTask.materialId || activeTask.subjectId) && (
              <button className={buttonOutlineLightClass} type="button" onClick={() => handleOpenContext(activeTask)}>
                Material e notas da sessão
              </button>
            )}
          </div>

          {activeSession && activeSession.status !== "interrupted" && (
            <p className="max-w-2xl text-[11px] leading-relaxed text-slate-300">
              Ao encerrar sem concluir, o tempo estudado fica salvo e o estudo continua marcado como pendente.
            </p>
          )}

          {activeSession?.status === "interrupted" && (
            <section className="grid max-w-2xl gap-3 rounded-xl border border-red-300/35 bg-red-950/20 p-3" id="interrupted-session-review" tabIndex={-1} aria-labelledby="interrupted-session-title">
              <div>
                <h3 id="interrupted-session-title" className="text-xs font-bold text-red-100">Revise o trecho incerto</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-red-100/80">
                  O aplicativo não somou o tempo desde o último checkpoint. Confirme somente o tempo efetivo conhecido ou retome descartando esse trecho.
                </p>
              </div>
              <label className="grid max-w-xs gap-1.5 text-xs font-semibold text-slate-100">
                Tempo efetivo confirmado (minutos)
                <input
                  className={inputClass}
                  type="number"
                  min={Math.ceil(activeSession.effectiveSeconds / 60)}
                  max="10080"
                  step="1"
                  value={recoveryMinutes}
                  onChange={(event) => setRecoveryMinutes(event.target.value)}
                  disabled={isBusy}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className={buttonPrimaryClass} type="button" onClick={() => void handleFinish("completed")} disabled={isBusy}>
                  Encerrar com tempo confirmado
                </button>
                <button className={buttonOutlineLightClass} type="button" onClick={handleResume} disabled={isBusy}>
                  Retomar sem o trecho incerto
                </button>
              </div>
            </section>
          )}

          {activeSession && (
            <details className="max-w-2xl rounded-xl border border-white/15 bg-white/5 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-100">Anotar resumo ou agendar revisão <span className="font-normal text-slate-300">(opcional)</span></summary>
            <div className="mt-3 grid gap-3">
            <div className="max-w-md rounded-xl border border-white/15 bg-white/5 p-3">
              <label className="grid gap-1.5 text-xs font-semibold text-slate-100">
                Agendar revisão ao concluir a sessão
                <input
                  className={inputClass}
                  type="date"
                  value={reviewOn}
                  onChange={(event) => setReviewOn(event.target.value)}
                  disabled={isBusy || !activeSession.subjectId}
                />
              </label>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                {activeSession.subjectId
                  ? "A revisão será criada somente se você concluir a tarefa; encerramentos parciais não agendam revisão."
                  : "Vincule a tarefa a um assunto para poder agendar uma revisão."}
              </p>
            </div>

            <section className="grid max-w-2xl gap-3 rounded-xl border border-white/15 bg-white/5 p-3" aria-labelledby="session-reflection-title">
              <div>
                <h3 id="session-reflection-title" className="text-xs font-bold text-slate-100">Resumo da sessão</h3>
                <p className="mt-1 text-[11px] text-slate-300">
                  Registro opcional ligado a esta sessão e ao assunto da tarefa.
                </p>
              </div>
              <label className="grid gap-1.5 text-xs font-semibold text-slate-100">
                O que você estudou ou aprendeu?
                <textarea
                  className={textareaClass}
                  value={sessionSummaryMarkdown}
                  onChange={(event) => setSessionSummaryMarkdown(event.target.value)}
                  maxLength={20_000}
                  disabled={isBusy || activeSession.status === "interrupted"}
                  placeholder="Resumo em Markdown (opcional)"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs font-semibold text-slate-100">
                  Dificuldade percebida
                  <select
                    className={selectClass}
                    value={sessionDifficulty ?? ""}
                    onChange={(event) =>
                      setSessionDifficulty(
                        event.target.value === "" ? null : event.target.value as StudySessionDifficulty,
                      )
                    }
                    disabled={isBusy || activeSession.status === "interrupted"}
                  >
                    <option value="">Não informada</option>
                    <option value="easy">Fácil</option>
                    <option value="normal">Regular</option>
                    <option value="hard">Difícil</option>
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-100">
                  Próximos passos
                  <textarea
                    className={textareaClass}
                    value={sessionNextSteps}
                    onChange={(event) => setSessionNextSteps(event.target.value)}
                    maxLength={5_000}
                    disabled={isBusy || activeSession.status === "interrupted"}
                    placeholder="O que revisar ou praticar depois?"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  className={buttonOutlineLightClass}
                  type="button"
                  onClick={() => void handleSaveSessionReflection()}
                  disabled={isBusy || activeSession.status === "interrupted"}
                >
                  Salvar resumo
                </button>
              </div>
            </section>
            </div>
            </details>
          )}
        </div>
      </section>

      {contextTask && (
        <section id="task-study-context" tabIndex={-1} className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-xs" aria-labelledby="task-context-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Eyebrow>Detalhes do estudo</Eyebrow>
              <h3 id="task-context-title" className="mt-1 font-heading text-lg font-bold text-ink">{contextTask.title}</h3>
              <p className="mt-1 text-xs text-muted">{contextTask.materialName ?? "Sem material vinculado"} · {contextTask.subjectName ?? "Sem assunto vinculado"}</p>
            </div>
            <button type="button" className={buttonQuietClass} onClick={handleCloseContext}>Fechar</button>
          </div>
          {contextTask.subjectId && <div>
            <button type="button" className={buttonSecondaryClass} disabled={contextNoteDirty} onClick={() => { if (contextTask.subjectId) onOpenSubjectQuestions(contextTask.subjectId); }}>Praticar questões deste assunto</button>
            {contextNoteDirty && <p className="mt-1 text-xs text-muted">Salve ou descarte as alterações da nota antes de abrir as questões.</p>}
          </div>}
          {contextLoading && <p className="text-sm text-muted" aria-live="polite">Carregando material da tarefa...</p>}
          {contextError && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">{contextError}</p>}
          {!contextLoading && contextTask.materialId && !contextMaterial && !contextError && (
            <p className="text-sm text-muted">O material vinculado não está disponível na biblioteca local.</p>
          )}
          <div className={contextMaterial?.mimeType === "application/pdf" && !contextMaterial.sourceUrl && (contextTask.materialId || contextTask.subjectId) && !contextLoading ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.75fr)]" : "grid gap-4"}>
            {contextMaterial?.mimeType === "application/pdf" && !contextMaterial.sourceUrl && (
              <Suspense fallback={<p className="text-sm text-muted">Abrindo leitor PDF...</p>}>
                <PdfReader material={contextMaterial} onClose={handleCloseContext} onMaterialUpdated={(updated) =>
                  setContextMaterials((current) => current.map((item) => item.id === updated.id ? updated : item))
                } />
              </Suspense>
            )}
            {contextMaterial && (contextMaterial.mimeType !== "application/pdf" || contextMaterial.sourceUrl) && (
              <button type="button" className={`${buttonSecondaryClass} justify-self-start`} onClick={() => void handleOpenExternalMaterial(contextMaterial.id)}>
                {contextMaterial.sourceUrl ? "Abrir link externo" : "Abrir no aplicativo padrão"}
              </button>
            )}
            {(contextTask.materialId || contextTask.subjectId) && !contextLoading && (
              <NotesPanel
                key={contextTask.id}
                plan={plan}
                materials={contextMaterials}
                refreshKey={0}
                contextMaterialId={contextTask.materialId}
                contextSubjectId={contextTask.subjectId}
                onDirtyChange={setContextNoteDirty}
                compact={Boolean(contextMaterial?.mimeType === "application/pdf" && !contextMaterial.sourceUrl)}
              />
            )}
          </div>
        </section>
      )}

      {/* 2. Main Dashboard Body - Tasks & Pomodoro above the fold */}
      <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
        {/* Task List Container */}
        <section className="flex flex-col rounded-2xl border border-line bg-card p-4 sm:p-5 lg:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
            <div>
              <h3 className="font-heading text-lg font-bold text-ink">
                Plano de hoje · {WEEKDAY_FULL[todayWeekday]}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setIsRoutineOpen((open) => !open)}
                className={`${buttonSecondaryClass} inline-flex items-center gap-1.5 px-3 py-1.5 text-xs`}
                aria-expanded={isRoutineOpen}
              >
                <FiCalendar className="size-3.5" aria-hidden="true" />
                <span>{isRoutineOpen ? "Fechar rotina" : "Rotina semanal"}</span>
              </button>
              {tasksToRender.filter((task) => task.status === "pending" || task.status === "partial").length > 1 && !activeSession && (
                <button
                  type="button"
                  onClick={openTimeAdjustment}
                  className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`}
                  aria-expanded={isAdjustmentOpen}
                >
                  Tenho menos tempo
                </button>
              )}
            </div>
          </div>

          {isRoutineOpen && (
            <WeeklyRoutinePanel
              items={weeklyRoutine}
              todayWeekday={todayWeekday}
              subjects={planSubjects}
              weeklyGoalMinutes={weeklyGoalMinutes}
              monthlyGoalMinutes={monthlyGoalMinutes}
              reviewIntervalsDays={reviewIntervalsDays}
              onAddItems={handleAddRoutineItems}
              onRemoveItem={handleRemoveRoutineItem}
              onSaveGoalsAndReviews={handleSaveGoalsAndReviews}
            />
          )}

          {weeklyStudiedSeconds !== null && weeklyGoalMinutes > 0 && (
            <div className="mt-3 rounded-xl border border-line bg-paper/60 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">Meta semanal</span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  {formatDuration(weeklyStudiedSeconds)} / {Math.round(weeklyGoalMinutes / 60)}h ({Math.min(100, Math.round((weeklyStudiedSeconds / (weeklyGoalMinutes * 60)) * 100))}%)
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-paper-deep">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((weeklyStudiedSeconds / (weeklyGoalMinutes * 60)) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {!activeSession && (
            <form
              className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(8.5rem,auto)] items-center gap-3 rounded-xl border border-line bg-paper/70 p-3 sm:flex sm:flex-wrap sm:gap-2 sm:p-2.5"
              onSubmit={(event) => {
                event.preventDefault();
                const chosenSubject = planSubjects.find((s) => s.id === quickSubjectId) ?? null;
                const title = quickTopic.trim() || (chosenSubject ? `Estudo de ${chosenSubject.name}` : "");
                if (!title) {
                  setActionError("Escolha uma disciplina ou digite o que você quer estudar agora.");
                  return;
                }
                void startInstantStudy({
                  title,
                  subjectId: chosenSubject?.id ?? null,
                  plannedMinutes: Number(quickMinutes) || 45,
                });
              }}
            >
              {planSubjects.length > 0 && (
                <select
                  aria-label="Disciplina para estudar agora"
                  className={`${selectClass} col-span-2 min-h-12 min-w-0 w-full text-base sm:col-span-1 sm:min-h-9 sm:min-w-40 sm:flex-1 sm:text-xs`}
                  value={quickSubjectId}
                  onChange={(event) => setQuickSubjectId(event.target.value)}
                  disabled={isQuickStarting}
                >
                  <option value="">Escolher disciplina...</option>
                  {planSubjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                aria-label="Tema do estudo rápido"
                className={`${inputClass} col-span-2 min-h-12 min-w-0 w-full text-base sm:col-span-1 sm:min-h-9 sm:min-w-44 sm:flex-1 sm:text-xs`}
                placeholder={planSubjects.length > 0 ? "Tema opcional (ex.: Crase)" : "O que você quer estudar agora?"}
                value={quickTopic}
                onChange={(event) => setQuickTopic(event.target.value)}
                disabled={isQuickStarting}
              />
              <div className="relative col-span-1 w-full sm:w-22 sm:shrink-0">
                <input
                  type="number"
                  aria-label="Duração em minutos"
                  min={5}
                  max={480}
                  step={5}
                  className={`${inputClass} min-h-12 px-2.5 pr-8 text-base tabular-nums sm:min-h-9 sm:text-xs`}
                  value={quickMinutes}
                  onChange={(event) => setQuickMinutes(event.target.value)}
                  disabled={isQuickStarting}
                />
                <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[10px] text-muted">
                  min
                </span>
              </div>
              <button
                type="submit"
                className={`${buttonPrimaryClass} col-span-1 inline-flex min-h-12 w-full items-center justify-center gap-1.5 px-3 text-sm sm:col-span-1 sm:min-h-9 sm:w-auto sm:justify-start sm:text-xs`}
                disabled={isQuickStarting}
              >
                <FiPlay className="size-3.5" aria-hidden="true" />
                <span>{isQuickStarting ? "Iniciando..." : "Estudar agora"}</span>
              </button>
            </form>
          )}

          {isAdjustmentOpen && (
            <section className="mt-4 grid gap-3 rounded-xl border border-blue-500/25 bg-blue-500/5 p-4" aria-labelledby="time-adjustment-title">
              <div>
                <h4 id="time-adjustment-title" className="text-sm font-bold text-ink">Ajustar o plano ao tempo disponível</h4>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  A prévia mantém a ordem dos estudos e preserva os concluídos. Tarefas que não couberem serão propostas para outra data; nada muda até você confirmar.
                </p>
              </div>
              {!adjustmentProposal ? (
                <form
                  className="grid gap-3 sm:grid-cols-[minmax(140px,.6fr)_minmax(180px,1fr)_auto_auto] sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const minutes = Number(adjustmentMinutes);
                    const proposal = proposeStudyDayAdjustment(tasksToRender, minutes, activeSession?.taskId ?? null);
                    if (!proposal) {
                      setActionError("Informe entre 1 e 1.440 minutos e tenha pelo menos dois estudos pendentes para ajustar.");
                      return;
                    }
                    setActionError(null);
                    setAdjustmentProposal(proposal);
                  }}
                >
                  <label className={fieldClass}>
                    Tenho (minutos)
                    <input className={inputClass} type="number" min="1" max="1440" step="1" value={adjustmentMinutes} onChange={(event) => setAdjustmentMinutes(event.target.value)} required />
                  </label>
                  <label className={fieldClass}>
                    Reagendar o restante para
                    <input className={inputClass} type="date" min={dailyPlan ? nextCalendarDate(dailyPlan.date) : undefined} value={adjustmentDate} onChange={(event) => setAdjustmentDate(event.target.value)} required />
                  </label>
                  <button type="submit" className={`${buttonPrimaryClass} text-xs`} disabled={isBusy}>Ver prévia</button>
                  <button type="button" className={`${buttonQuietClass} text-xs`} onClick={() => setIsAdjustmentOpen(false)} disabled={isBusy}>Cancelar</button>
                </form>
              ) : (
                <div className="grid gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                      <p className="text-xs font-bold text-ink">Manter hoje · até {adjustmentMinutes} min</p>
                      <ul className="mt-2 grid gap-1.5 text-xs text-muted">
                        {adjustmentProposal.keptTasks.map((task, index) => (
                          <li key={task.id}>
                            {index + 1}. {task.title} · {task.plannedMinutes} min
                            {index === 0 && adjustmentProposal.suggestedMinutesForFirstTask !== null && adjustmentProposal.suggestedMinutesForFirstTask < task.plannedMinutes
                              ? ` (sugestão: faça ${adjustmentProposal.suggestedMinutesForFirstTask} min e encerre como parcial)`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                      <p className="text-xs font-bold text-ink">Propor para {formatReviewDate(adjustmentDate)}</p>
                      {adjustmentProposal.rescheduledTasks.length > 0 ? (
                        <ul className="mt-2 grid gap-1.5 text-xs text-muted">
                          {adjustmentProposal.rescheduledTasks.map((task) => <li key={task.id}>{task.title} · {task.plannedMinutes} min</li>)}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-muted">Nenhum estudo precisa mudar de data.</p>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted">
                    A sugestão segue a ordem atual do plano; não estima pesos, dificuldade nem domínio. Se confirmar, cada reagendamento será salvo individualmente. Se houver falha, o app informa quantos já foram aplicados.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={`${buttonPrimaryClass} text-xs`} onClick={() => void applyTimeAdjustment()} disabled={isBusy || isApplyingAdjustment}>
                      {isApplyingAdjustment ? "Aplicando ajuste..." : "Confirmar ajuste"}
                    </button>
                    <button type="button" className={`${buttonSecondaryClass} text-xs`} onClick={() => setAdjustmentProposal(null)} disabled={isBusy}>Editar prévia</button>
                    <button type="button" className={`${buttonQuietClass} text-xs`} onClick={() => { setAdjustmentProposal(null); setIsAdjustmentOpen(false); }} disabled={isBusy}>Cancelar</button>
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="mt-4 flex flex-1 flex-col gap-3">
          {cycleSuggestion && activeTask && (
            <details className="rounded-xl border border-line bg-paper px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-muted">
                Ver alternativa: {cycleSuggestion.subjectName} · {cycleSuggestion.plannedMinutes} min
              </summary>
              <div className="mt-3">
                <CycleSuggestionCard
                suggestion={cycleSuggestion}
                isBusy={isBusy}
                onAccept={() => void handleAcceptCycleAction()}
                />
              </div>
            </details>
            )}
            {pendingRoutineItems.map((routineItem) => (
              <div
                key={routineItem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-500/30 bg-blue-500/5 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-blue-600/15 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                      Rotina de {WEEKDAY_FULL[todayWeekday]}
                    </span>
                    <span className="font-mono text-xs text-muted">{routineItem.plannedMinutes} min</span>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-ink">{routineItem.subjectName}</p>
                </div>
                <button
                  type="button"
                  disabled={isQuickStarting || Boolean(activeSession)}
                  onClick={() =>
                    void startInstantStudy({
                      title: `Estudo de ${routineItem.subjectName}`,
                      subjectId: routineItem.subjectId,
                      plannedMinutes: routineItem.plannedMinutes,
                    })
                  }
                  className={`${buttonPrimaryClass} inline-flex min-h-8 items-center gap-1.5 px-3 py-1 text-xs`}
                >
                  <FiPlay className="size-3.5" aria-hidden="true" />
                  <span>Começar</span>
                </button>
              </div>
            ))}
            {tasksToRender.length > 0 ? (
              tasksToRender.map((task, index) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  index={index}
                  isNextAction={!activeSession && task.id === activeTask?.id}
                  isActive={activeSession?.taskId === task.id}
                  isBusy={isBusy}
                  onStart={() => handleStart(task)}
                  onSkip={() => handleSkip(task)}
                  onReschedule={(date) => handleReschedule(task, date)}
                  onOpenContext={() => handleOpenContext(task)}
                />
              ))
            ) : pendingRoutineItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
                <p className="text-sm text-muted">Nenhum estudo agendado para {WEEKDAY_FULL[todayWeekday].toLowerCase()}.</p>
                <p className="text-xs text-muted">
                  Use a barra acima para <strong>Estudar agora</strong> ou clique em <strong>Rotina semanal</strong> para fixar matérias nos dias da semana.
                </p>
              </div>
            ) : null}
          </div>
        </section>

        {/* Right Utility Cards */}
        <div className="grid gap-4">
          <section className="flex flex-col justify-between rounded-2xl border border-line bg-card p-5 shadow-xs" aria-labelledby="pomodoro-title">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Eyebrow>Ritmo de Foco</Eyebrow>
                <h4 id="pomodoro-title" className="mt-1 font-heading text-base font-bold text-ink">
                  Pomodoro
                </h4>
              </div>
              <span className="rounded-full bg-blue-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-blue-600">
                {pomodoroPhaseLabel}
              </span>
            </div>

            <p className="mt-4 text-center font-mono text-4xl font-extrabold tabular-nums text-ink">
              {formatPomodoroTime(pomodoroSecondsLeft)}
            </p>

            {activeSession ? (
              <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-xs text-ink">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-blue-600"
                  checked={pomodoroLinkedToSession}
                  disabled={activeSession.status === "interrupted" || isPomodoroTransitioning}
                  onChange={(event) => {
                    setPomodoroLinkedToSession(event.target.checked);
                    setPomodoroMessage(
                      event.target.checked
                        ? "Pomodoro sincronizado com a sessão de estudo."
                        : "Pomodoro livre; a sessão segue seu próprio cronômetro.",
                    );
                  }}
                />
                <span>
                  <span className="block font-semibold">Sincronizar com a sessão de estudo</span>
                  <span className="mt-0.5 block text-muted">
                    {activeSession.status === "interrupted"
                      ? "Retome a sessão para poder sincronizar."
                      : "Ligado: foco e pausas também pausam e retomam a sessão."}
                  </span>
                </span>
              </label>
            ) : (
              <p className="mt-2 text-center text-[11px] text-muted">
                Modo livre · funciona mesmo sem iniciar uma sessão de estudo.
              </p>
            )}

            <div className="mt-3">
              <button
                type="button"
                aria-expanded={isPomodoroSettingsOpen}
                onClick={() => setIsPomodoroSettingsOpen((open) => !open)}
                className={`${buttonSecondaryClass} flex w-full items-center justify-between gap-2 px-3 py-2 text-xs`}
              >
                <span className="inline-flex items-center gap-2 font-semibold text-ink">
                  <FiSliders className="size-3.5 text-blue-500" aria-hidden="true" />
                  <span>Ajustar tempos</span>
                </span>
                <span className="inline-flex items-center gap-2 font-mono text-[11px] text-muted">
                  <span>{pomodoroSettings.focusMinutes}m · {pomodoroSettings.shortBreakMinutes}m · {pomodoroSettings.longBreakMinutes}m</span>
                  <FiChevronDown
                    className={`size-3.5 transition-transform duration-150 ${isPomodoroSettingsOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {isPomodoroSettingsOpen && (
                <div className="mt-2 grid gap-2 rounded-xl border border-line bg-paper p-3 sm:grid-cols-3">
                  <PomodoroMinuteInput
                    label="Foco"
                    value={pomodoroSettings.focusMinutes}
                    max={360}
                    disabled={pomodoroRunning || isPomodoroTransitioning}
                    onChange={(minutes) => handlePomodoroSettingChange("focusMinutes", minutes)}
                  />
                  <PomodoroMinuteInput
                    label="Pausa curta"
                    value={pomodoroSettings.shortBreakMinutes}
                    max={120}
                    disabled={pomodoroRunning || isPomodoroTransitioning}
                    onChange={(minutes) => handlePomodoroSettingChange("shortBreakMinutes", minutes)}
                  />
                  <PomodoroMinuteInput
                    label="Pausa longa"
                    value={pomodoroSettings.longBreakMinutes}
                    max={180}
                    disabled={pomodoroRunning || isPomodoroTransitioning}
                    onChange={(minutes) => handlePomodoroSettingChange("longBreakMinutes", minutes)}
                  />
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {!pomodoroRunning ? (
                <button
                  type="button"
                  className={`${buttonPrimaryClass} min-h-9 px-3 text-xs`}
                  onClick={handleStartPomodoro}
                  disabled={isPomodoroTransitioning}
                >
                  {pomodoroPhase === "focus" ? "Iniciar Foco" : "Iniciar Intervalo"}
                </button>
              ) : (
                <button
                  type="button"
                  className={`${buttonSecondaryClass} min-h-9 px-3 text-xs`}
                  onClick={() => void handlePausePomodoro()}
                  disabled={isPomodoroTransitioning}
                >
                  Pausar Pomodoro
                </button>
              )}
              <button
                type="button"
                className={`${buttonQuietClass} min-h-9 px-3 text-xs`}
                onClick={() => void handleResetPomodoro()}
                disabled={isPomodoroTransitioning}
              >
                Reiniciar
              </button>
              <button
                type="button"
                className={`${buttonQuietClass} inline-flex min-h-9 items-center gap-1.5 px-3 text-xs`}
                onClick={() => setPomodoroMuted((muted) => !muted)}
                aria-pressed={pomodoroMuted}
                title={pomodoroMuted ? "Ativar som ao fim do ciclo" : "Silenciar som ao fim do ciclo"}
              >
                {pomodoroMuted ? (
                  <>
                    <FiVolumeX className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Sem som</span>
                  </>
                ) : (
                  <>
                    <FiVolume2 className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Som ativo</span>
                  </>
                )}
              </button>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              {pomodoroMessage || "Temporizador independente das sessões de estudo."}
            </p>
          </section>
        </div>
      </div>

      {/* 3. Revisões, prioridades e resumo do dia */}
      {dailyPlan && plan && <ExamPriority date={dailyPlan.date} plan={plan} dailyPlan={dailyPlan} onOpenPlan={() => onOpenPlan()} />}
      {dailyPlan && plan && <StudyRecommendation date={dailyPlan.date} plan={plan} onOpenSubject={onOpenSubjectQuestions} />}
      {dailyPlan && (
        <div className="grid gap-4">
          <StudyReviewHub date={dailyPlan.date} reviewCount={dailyPlan.reviews.length} onOpenCards={onOpenCards} onOpenQuestions={onOpenQuestions} />
          <ReviewQueue reviews={dailyPlan.reviews} onDataChanged={onDataChanged} timezone={timezone} />
        </div>
      )}

      {(tasksToRender.length > 0 || activeSession) && (
        <details className="rounded-2xl border border-line bg-card px-4 py-3 shadow-xs">
          <summary className="cursor-pointer text-xs font-semibold text-muted">
            Resumo do dia · {completedTaskCount} de {tasksToRender.length} estudos concluídos · {plannedMinutes} min planejados
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <div className="glass-card rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-semibold text-muted">Estudos de hoje</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">{tasksToRender.length}</p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-paper-deep">
                <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${taskProgressPercent}%` }} />
              </div>
              <p className="mt-2 text-[11px] text-muted">{taskProgressPercent}% concluído</p>
            </div>
            <div className="glass-card rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-semibold text-muted">Estudos concluídos</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">{completedTaskCount}</p>
              <p className="mt-2 text-[11px] text-muted font-semibold">Atualizado pelo plano de estudos</p>
            </div>
            <div className="glass-card rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-semibold text-muted">Tempo Planejado</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">{plannedMinutes} min</p>
              <p className="mt-2 text-[11px] text-muted font-medium">Soma das tarefas do dia</p>
            </div>
            <div className="glass-card rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-semibold text-muted">Sessão Atual</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">
                {activeSession ? formatDuration(getElapsedSeconds(activeSession, now)) : "Nenhuma"}
              </p>
              <p className="mt-2 text-[11px] text-muted">Tempo efetivo em andamento</p>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

function TaskCard({
  task,
  index,
  isNextAction,
  isActive,
  isBusy,
  onStart,
  onSkip,
  onReschedule,
  onOpenContext,
}: {
  task: StudyTaskSummary;
  index: number;
  isNextAction: boolean;
  isActive: boolean;
  isBusy: boolean;
  onStart: () => void;
  onSkip: () => void;
  onReschedule: (date: string) => Promise<boolean>;
  onOpenContext: () => void;
}) {
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [newDate, setNewDate] = useState(task.scheduledFor);
  const isCompleted = task.status === "completed";

  return (
    <div
      className={`flex flex-col gap-3 rounded-2xl border p-4.5 transition-all duration-150 ease-out ${
        isActive
          ? "border-orange-500/50 bg-orange-500/5 shadow-xs"
          : isCompleted
          ? "border-emerald-500/30 bg-emerald-500/5 opacity-85"
          : "border-line bg-paper/70 hover:border-blue-500/30 hover:bg-paper shadow-xs"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <span
            className={`flex size-7.5 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold transition-transform ${
              isActive
                ? "bg-orange-500 text-white shadow-xs scale-105"
                : isCompleted
                ? "bg-emerald-500 text-white shadow-xs"
                : "bg-paper-deep text-muted border border-line"
            }`}
          >
            {isCompleted ? <FiCheck className="size-3.5" aria-hidden="true" /> : `${index + 1}`.padStart(2, "0")}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                {task.subjectName || "Geral"}
              </span>
              <span className="text-xs font-medium text-muted tabular-nums font-mono">{task.plannedMinutes} min</span>
            </div>
            <h4 className="mt-1 font-bold text-sm leading-snug text-ink">{task.title}</h4>
            {task.objective && <p className="mt-1 text-xs text-muted leading-relaxed text-pretty">{task.objective}</p>}
            {task.materialName && <p className="mt-1 truncate text-[11px] text-blue-700 dark:text-blue-300">Material: {task.materialName}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isActive ? (
            <span className="rounded-full bg-orange-500/20 px-3 py-1 text-xs font-bold text-orange-600 dark:text-orange-400 animate-pulse">
              Em andamento
            </span>
          ) : isCompleted ? (
            <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              Concluída
            </span>
          ) : null}
        </div>
      </div>

      {!isCompleted && !isActive && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStart}
            disabled={isBusy}
            className={`${isNextAction ? buttonPrimaryClass : buttonSecondaryClass} min-h-9 px-3 py-1.5 text-xs`}
          >
            ▶ {isNextAction ? "Começar agora" : "Começar"}
          </button>
          {(task.materialId || task.subjectId) && (
            <button type="button" className={`${buttonQuietClass} min-h-9 px-2.5 py-1.5 text-xs`} onClick={onOpenContext}>
              Material e notas
            </button>
          )}
          <details className="self-start">
            <summary className="cursor-pointer list-none px-2 py-1.5 text-xs font-semibold text-muted hover:text-ink">
              Mais opções ▾
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setIsEditingDate((editing) => !editing)} disabled={isBusy}
                className={`${buttonQuietClass} px-2.5 py-1.5 text-xs`}>
                {isEditingDate ? "Cancelar reagendamento" : "Reagendar"}
              </button>
              <button type="button" onClick={onSkip} disabled={isBusy} className={`${buttonQuietClass} px-2.5 py-1.5 text-xs`}>
                Pular tarefa
              </button>
            </div>
            {isEditingDate && (
              <div className="mt-2 flex items-center gap-2 border-t border-line pt-2.5">
                <label className="grid gap-1 text-xs font-semibold text-muted">
                  Nova data
                  <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={`${inputClass} w-auto px-2.5 py-1 text-xs`} />
                </label>
                <button type="button" disabled={isBusy || !newDate} onClick={async () => { if (await onReschedule(newDate)) setIsEditingDate(false); }}
                  className={`${buttonSecondaryClass} mt-4 px-3 py-1.5 text-xs`}>
                  Salvar data
                </button>
              </div>
            )}
          </details>
        </div>
      )}
      {(isCompleted || isActive) && (task.materialId || task.subjectId) && (
        <button type="button" className={`${buttonQuietClass} self-start px-2.5 py-1.5 text-xs`} onClick={onOpenContext}>
          Abrir material e notas
        </button>
      )}
    </div>
  );
}

function CycleSuggestionCard({
  suggestion,
  isBusy,
  onAccept,
}: {
  suggestion: StudyCycleSuggestion;
  isBusy: boolean;
  onAccept: () => void;
}) {
  return (
    <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Próximo estudo sugerido</p>
          <h4 className="mt-1 font-heading text-base font-bold text-ink">{suggestion.subjectName}</h4>
          <p className="mt-1 text-xs text-muted">{suggestion.plannedMinutes} minutos</p>
        </div>
        <button
          type="button"
          className={`${buttonPrimaryClass} px-3 py-1.5 text-xs`}
          onClick={onAccept}
          disabled={isBusy}
        >
          {isBusy ? "Adicionando..." : "Adicionar estudo de hoje"}
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        Adicione este estudo à lista de hoje quando quiser fazê-lo.
      </p>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}m ${remainingSeconds.toString().padStart(2, "0")}s`;
}

function formatDurationClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function formatReviewDate(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatPomodoroTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainingSeconds
    .toString()
    .padStart(2, "0")}`;
}

function getPomodoroPhaseLabel(phase: PomodoroPhase): string {
  if (phase === "focus") return "Foco";
  return phase === "short_break" ? "Pausa curta" : "Pausa longa";
}

function getPomodoroPhaseSeconds(
  phase: PomodoroPhase,
  settings: PomodoroSettings,
): number {
  if (phase === "focus") return settings.focusMinutes * 60;
  return (phase === "short_break" ? settings.shortBreakMinutes : settings.longBreakMinutes) * 60;
}

function getElapsedSeconds(session: StudySessionSummary, now: number): number {
  if (session.status !== "active") return session.effectiveSeconds;
  const startedAt = session.activeStartedAt ?? session.startedAt;
  const normalized = startedAt.includes("T") ? startedAt : startedAt.replace(" ", "T");
  const startTime = Date.parse(/([zZ]|[+-]\d{2}:\d{2})$/.test(normalized) ? normalized : `${normalized}Z`);
  if (Number.isNaN(startTime)) return session.effectiveSeconds;
  return session.effectiveSeconds + Math.max(0, Math.floor((now - startTime) / 1000));
}

function PomodoroMinuteInput({
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(1, parsed));
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <label className={fieldClass}>
      {label}
      <div className="relative">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          step={1}
          className={`${inputClass} min-h-9 px-2.5 pr-10 text-xs tabular-nums`}
          value={draft}
          disabled={disabled}
          onChange={(event) => {
            const raw = event.target.value;
            setDraft(raw);
            const parsed = Number.parseInt(raw, 10);
            if (Number.isFinite(parsed) && parsed >= 1 && parsed <= max) {
              onChange(parsed);
            }
          }}
          onBlur={() => commit(draft)}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[11px] font-medium text-muted">
          min
        </span>
      </div>
    </label>
  );
}
