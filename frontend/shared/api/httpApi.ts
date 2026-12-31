import type { CursouConApi } from "./client";
import { getApiBaseUrl } from "./runtime";
import type {
  AcceptStudyCycleActionResult,
  AppPreferences,
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthSessionResponse,
  AuthUser,
  CompleteStudyReviewResult,
  CreateExternalSimulationRequest,
  CreateManualStudyResult,
  DailyPlan,
  DiscursiveQuestionSummary,
  ExternalSimulationSummary,
  FinishStudySessionResult,
  FlashcardSummary,
  GamificationOverview,
  InterestProfile,
  ManualContestSummary,
  MaterialSummary,
  NoteSummary,
  NotebookSummary,
  PreparationSummary,
  ProgressPeriodAnalytics,
  QuestionPerformanceSummary,
  QuestionSummary,
  ReuseSubjectResult,
  ReviseQuestionResult,
  SimulationDetail,
  SimulationResult,
  SimulationSummary,
  StudyPlan,
  StudyPlanningSummary,
  StudyProgressSummary,
  StudyReviewSummary,
  StudyRoutineSettings,
  StudySessionSummary,
  SubjectSummary,
  WorkspaceSummary,
} from "./types";

export class HttpApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpApiError";
    this.status = status;
  }
}

export function resolveApiBaseUrl(configured = getApiBaseUrl(), _isDev = import.meta.env.DEV): string {
  return configured || "";
}

export function getApiErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export async function httpRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      if (!response.ok) {
        throw new HttpApiError(
          response.status,
          `Erro HTTP ${response.status}: o servidor retornou uma resposta inválida.`,
        );
      }
      throw new Error("O servidor retornou uma resposta que não está em formato JSON.");
    }
  }

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "message" in data
        ? Array.isArray((data as { message: unknown }).message)
          ? (data as { message: string[] }).message.join("; ")
          : String((data as { message: unknown }).message)
        : `Erro HTTP ${response.status}`;
    throw new HttpApiError(response.status, message);
  }
  return data as T;
}

function unsupportedInWeb(feature: string): never {
  throw new Error(`${feature} não está disponível no navegador.`);
}

type ParsedBatchQuestion = {
  supportTextMarkdown?: string | null;
  statementMarkdown: string;
  questionType: "multiple_choice" | "true_false";
  options: Array<{ key: string; text: string }>;
  answerKey: string | null;
  explanationMarkdown: string | null;
  subjectId: string | null;
  board: string | null;
  organization: string | null;
  role: string | null;
  examYear: number | null;
};

function stripMarkdownJsonFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1]!.trim() : trimmed;
}

function normalizeTextKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function normalizeTrueFalseKey(raw: string): "true" | "false" | null {
  const upper = raw.trim().toUpperCase();
  if (upper === "C" || upper === "CERTO" || upper === "TRUE" || upper === "V" || upper === "VERDADEIRO") {
    return "true";
  }
  if (upper === "E" || upper === "ERRADO" || upper === "FALSE" || upper === "F" || upper === "FALSO") {
    return "false";
  }
  return null;
}

function normalizeAnswerKey(
  rawAnswerKey: unknown,
  questionType: "multiple_choice" | "true_false",
): string | null {
  if (rawAnswerKey === undefined || rawAnswerKey === null) return null;
  const trimmed = String(rawAnswerKey).trim();
  if (!trimmed) return null;
  if (questionType === "true_false") {
    return normalizeTrueFalseKey(trimmed) ?? trimmed.toLowerCase();
  }
  return trimmed.toUpperCase();
}

function parseJsonQuestionBatch(
  rawText: string,
  fallbackSubjectId: string | null,
  requireAnswerKey: boolean,
  subjects: SubjectSummary[] = [],
) {
  let decoded: unknown;
  try {
    decoded = JSON.parse(stripMarkdownJsonFence(rawText));
  } catch {
    throw new Error("O texto informado não é um JSON válido.");
  }

  const rootObj = typeof decoded === "object" && decoded !== null && !Array.isArray(decoded)
    ? (decoded as Record<string, unknown>)
    : null;

  const list = Array.isArray(decoded)
    ? decoded
    : rootObj && Array.isArray(rootObj.questions)
      ? rootObj.questions
      : rootObj && Array.isArray(rootObj.questoes)
        ? rootObj.questoes
        : null;

  if (!list) {
    throw new Error("O JSON deve ser uma lista de questões ou um objeto com a chave 'questoes' ou 'questions'.");
  }

  const subjectByNormName = new Map<string, SubjectSummary>();
  const subjectById = new Map<string, SubjectSummary>();
  for (const subj of subjects) {
    subjectById.set(subj.id, subj);
    const key = normalizeTextKey(subj.name);
    if (!subjectByNormName.has(key)) subjectByNormName.set(key, subj);
  }
  const fallbackSubject = fallbackSubjectId ? (subjectById.get(fallbackSubjectId) ?? null) : null;

  const sharedTextsById = new Map<string, string>();
  const rawSharedTexts =
    rootObj?.textos ??
    rootObj?.texts ??
    rootObj?.textosApoio ??
    rootObj?.textos_apoio ??
    rootObj?.supportTexts;
  if (Array.isArray(rawSharedTexts)) {
    for (const entry of rawSharedTexts) {
      if (typeof entry !== "object" || entry === null) continue;
      const t = entry as Record<string, unknown>;
      const id = String(t.id ?? t.codigo ?? t.key ?? "").trim();
      const body = String(t.conteudo ?? t.content ?? t.texto ?? t.text ?? t.markdown ?? "").trim();
      if (!id || !body) continue;
      const title = String(t.titulo ?? t.title ?? "").trim();
      const formatted = title ? `**${title}**\n\n${body}` : body;
      sharedTextsById.set(id.toLowerCase(), formatted);
    }
  } else if (typeof rawSharedTexts === "object" && rawSharedTexts !== null) {
    for (const [k, v] of Object.entries(rawSharedTexts as Record<string, unknown>)) {
      const id = k.trim();
      const body = typeof v === "string" ? v.trim() : "";
      if (id && body) sharedTextsById.set(id.toLowerCase(), body);
    }
  }

  const rootBoard = rootObj?.banca ?? rootObj?.board ?? null;
  const rootOrganization = rootObj?.orgao ?? rootObj?.organization ?? null;
  const rootRole = rootObj?.cargo ?? rootObj?.role ?? null;
  const rootYearRaw = rootObj?.ano ?? rootObj?.examYear ?? null;
  const rootYear =
    typeof rootYearRaw === "number" && Number.isInteger(rootYearRaw)
      ? rootYearRaw
      : typeof rootYearRaw === "string" && /^\d{4}$/.test(rootYearRaw.trim())
        ? Number(rootYearRaw.trim())
        : null;

  const validQuestions: Array<{
    originalIndex: number;
    subjectName: string | null;
    resolvedSubjectName: string | null;
    payload: ParsedBatchQuestion;
  }> = [];
  const issues: Array<{ index: number; kind: "invalid" | "duplicate" | "warning"; externalId: string | null; message: string }> = [];
  const unmatchedSubjectsSet = new Set<string>();
  let missingAnswerKeyCount = 0;

  list.forEach((raw, index) => {
    if (typeof raw !== "object" || raw === null) {
      issues.push({ index, kind: "invalid", externalId: null, message: "Item não é um objeto." });
      return;
    }
    const item = raw as Record<string, unknown>;
    const statement = String(item.statementMarkdown ?? item.statement ?? item.enunciado ?? "").trim();
    if (!statement) {
      issues.push({ index, kind: "invalid", externalId: null, message: "Enunciado ausente." });
      return;
    }
    const rawType = String(item.questionType ?? item.type ?? item.tipo ?? "multiple_choice").trim().toLowerCase();
    const questionType: "multiple_choice" | "true_false" =
      rawType === "true_false" || rawType === "certo_errado" || rawType === "ce"
        ? "true_false"
        : "multiple_choice";

    const normalizeOptionKey = (rawKey: string): string => {
      if (questionType === "true_false") {
        return normalizeTrueFalseKey(rawKey) ?? rawKey.trim().toLowerCase();
      }
      return rawKey.trim().toUpperCase();
    };

    const rawOptions = item.options ?? item.alternativas;
    let options: Array<{ key: string; text: string }> = [];
    if (Array.isArray(rawOptions)) {
      options = rawOptions
        .map((opt) => {
          if (typeof opt !== "object" || opt === null) return null;
          const o = opt as Record<string, unknown>;
          const key = normalizeOptionKey(String(o.key ?? o.letra ?? ""));
          const text = String(o.text ?? o.texto ?? "").trim();
          return key && text ? { key, text } : null;
        })
        .filter((opt): opt is { key: string; text: string } => opt !== null);
    } else if (typeof rawOptions === "object" && rawOptions !== null) {
      options = Object.entries(rawOptions as Record<string, unknown>)
        .map(([k, v]) => {
          const key = normalizeOptionKey(k);
          const text = String(v ?? "").trim();
          return key && text ? { key, text } : null;
        })
        .filter((opt): opt is { key: string; text: string } => opt !== null);
    }

    if (options.length === 0 && questionType === "true_false") {
      options = [
        { key: "true", text: "Certo" },
        { key: "false", text: "Errado" },
      ];
    }

    if (options.length < 2) {
      issues.push({ index, kind: "invalid", externalId: null, message: "Informe ao menos 2 alternativas válidas." });
      return;
    }

    const answerKey = normalizeAnswerKey(item.answerKey ?? item.gabarito, questionType);
    if (!answerKey) {
      missingAnswerKeyCount += 1;
    }
    if (requireAnswerKey && !answerKey) {
      issues.push({ index, kind: "invalid", externalId: null, message: "Gabarito obrigatório ausente." });
      return;
    }
    if (answerKey && !options.some((o) => o.key === answerKey)) {
      issues.push({ index, kind: "invalid", externalId: null, message: `Gabarito '${answerKey}' não existe nas alternativas.` });
      return;
    }

    const explanationRaw = item.explanationMarkdown ?? item.comentario ?? item.explanation ?? null;
    const directSupportRaw =
      item.supportTextMarkdown ??
      item.supportText ??
      item.textoApoio ??
      item.texto_apoio ??
      item.textoBase ??
      item.texto_base ??
      null;
    const supportRefIdRaw =
      item.textoId ?? item.texto_id ?? item.textId ?? item.supportTextId ?? null;
    let supportTextMarkdown: string | null =
      typeof directSupportRaw === "string" && directSupportRaw.trim()
        ? directSupportRaw.trim()
        : null;
    if (!supportTextMarkdown && supportRefIdRaw !== null && supportRefIdRaw !== undefined) {
      const refKey = String(supportRefIdRaw).trim().toLowerCase();
      if (refKey && sharedTextsById.has(refKey)) {
        supportTextMarkdown = sharedTextsById.get(refKey) ?? null;
      }
    }
    const itemBoard = item.board ?? item.banca ?? rootBoard;
    const itemOrganization = item.organization ?? item.orgao ?? rootOrganization;
    const itemRole = item.role ?? item.cargo ?? rootRole;
    const itemYearRaw = item.examYear ?? item.ano ?? rootYear;
    const examYear =
      typeof itemYearRaw === "number" && Number.isInteger(itemYearRaw)
        ? itemYearRaw
        : typeof itemYearRaw === "string" && /^\d{4}$/.test(itemYearRaw.trim())
          ? Number(itemYearRaw.trim())
          : null;
    const subjectNameRaw = item.assunto ?? item.subjectName ?? null;
    const subjectName = subjectNameRaw ? String(subjectNameRaw).trim() || null : null;

    let resolvedSubjectId: string | null = null;
    let resolvedSubjectName: string | null = null;
    if (typeof item.subjectId === "string" && item.subjectId.trim()) {
      resolvedSubjectId = item.subjectId.trim();
      resolvedSubjectName = subjectById.get(resolvedSubjectId)?.name ?? subjectName;
    } else if (subjectName) {
      const matched = subjectByNormName.get(normalizeTextKey(subjectName));
      if (matched) {
        resolvedSubjectId = matched.id;
        resolvedSubjectName = matched.name;
      } else {
        unmatchedSubjectsSet.add(subjectName);
        resolvedSubjectId = fallbackSubjectId;
        resolvedSubjectName = fallbackSubject?.name ?? null;
      }
    } else {
      resolvedSubjectId = fallbackSubjectId;
      resolvedSubjectName = fallbackSubject?.name ?? null;
    }

    validQuestions.push({
      originalIndex: index,
      subjectName,
      resolvedSubjectName,
      payload: {
        supportTextMarkdown,
        statementMarkdown: statement,
        questionType,
        options,
        answerKey,
        explanationMarkdown: explanationRaw ? String(explanationRaw).trim() || null : null,
        subjectId: resolvedSubjectId,
        board: itemBoard ? String(itemBoard).trim() || null : null,
        organization: itemOrganization ? String(itemOrganization).trim() || null : null,
        role: itemRole ? String(itemRole).trim() || null : null,
        examYear,
      },
    });
  });

  return {
    totalItems: list.length,
    validQuestions,
    issues,
    missingAnswerKeyCount,
    unmatchedSubjects: Array.from(unmatchedSubjectsSet),
  };
}

async function fetchSubjectsBestEffort(): Promise<SubjectSummary[]> {
  try {
    const plan = await httpRequest<StudyPlan>("/api/study-plans");
    return Array.isArray(plan?.subjects) ? plan.subjects : [];
  } catch {
    return [];
  }
}


export const httpApi: CursouConApi = {
  getDesktopErrorMessage: getApiErrorMessage,

  // Auth (HttpOnly cookie session via credentials: "include")
  getCurrentUser: async (): Promise<AuthUser | null> => {
    try {
      return await httpRequest<AuthUser>("/api/auth/me");
    } catch (error) {
      if (error instanceof HttpApiError && (error.status === 401 || error.status === 403)) {
        return null;
      }
      throw error;
    }
  },
  login: async (request: AuthLoginRequest): Promise<AuthSessionResponse> =>
    httpRequest<AuthSessionResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  register: async (request: AuthRegisterRequest): Promise<AuthSessionResponse> =>
    httpRequest<AuthSessionResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  logout: async (): Promise<void> => {
    await httpRequest<void>("/api/auth/logout", { method: "POST" });
  },

  // Workspace, Preferences & Diagnostic
  getActiveWorkspace: async (): Promise<WorkspaceSummary | null> =>
    httpRequest<WorkspaceSummary | null>("/api/workspaces/active"),
  getRecentWorkspaces: async () => [],
  createWorkspace: async () => unsupportedInWeb("Criação de pasta local"),
  openWorkspace: async () => unsupportedInWeb("Abertura de pasta local"),
  pickWorkspaceDirectory: async () => unsupportedInWeb("Seleção de pasta local"),
  pickDirectory: async () => unsupportedInWeb("Seleção de pasta local"),
  pickMaterialFile: async () => unsupportedInWeb("Seleção de arquivo local (use a aba Link de um site)"),
  pickPdfFile: async () => unsupportedInWeb("Seleção de PDF local (configure storage S3/R2)"),
  pickQuestionImportFile: async () => unsupportedInWeb("Seleção de arquivo .json local (use a aba Colar JSON)"),
  getAppDiagnostic: async () => httpRequest("/api/diagnostic"),
  exportDiagnostic: async () => unsupportedInWeb("Exportação de diagnóstico em pasta local"),
  getAppPreferences: async (): Promise<AppPreferences> =>
    httpRequest<AppPreferences>("/api/preferences"),
  saveAppPreferences: async (request: AppPreferences): Promise<AppPreferences> =>
    httpRequest<AppPreferences>("/api/preferences", {
      method: "PUT",
      body: JSON.stringify(request),
    }),

  // Study Plan & Cycle
  getStudyPlan: async (): Promise<StudyPlan> => httpRequest<StudyPlan>("/api/study-plans"),
  createPreparation: async (request): Promise<PreparationSummary> =>
    httpRequest<PreparationSummary>("/api/study-plans/preparations", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  setPrimaryPreparation: async (request): Promise<PreparationSummary> =>
    httpRequest<PreparationSummary>(
      `/api/study-plans/preparations/${encodeURIComponent(request.preparationId)}/primary`,
      { method: "PATCH" },
    ),
  savePreparationExamConfig: async (request): Promise<PreparationSummary> =>
    httpRequest<PreparationSummary>(
      `/api/study-plans/preparations/${encodeURIComponent(request.preparationId)}/exam-config`,
      {
        method: "PATCH",
        body: JSON.stringify({
          referenceMaterialId: request.referenceMaterialId,
          referenceDocumentStatus: request.referenceDocumentStatus,
          examRulesMarkdown: request.examRulesMarkdown,
          subjectWeights: request.subjectExamWeights,
        }),
      },
    ),
  getStudyPlanning: async (request): Promise<StudyPlanningSummary> =>
    httpRequest<StudyPlanningSummary>(
      `/api/study-plans/preparations/${encodeURIComponent(request.preparationId)}/planning`,
    ),
  saveStudyPlanning: async (request): Promise<StudyPlanningSummary> =>
    httpRequest<StudyPlanningSummary>(
      `/api/study-plans/preparations/${encodeURIComponent(request.preparationId)}/planning`,
      {
        method: "PUT",
        body: JSON.stringify({
          availability: request.availability,
          subjectPriorities: request.subjectPriorities,
          reviewReservePercent: request.reviewReservePercent,
          cycleSlots: request.cycleSlots,
        }),
      },
    ),
  advanceStudyCycle: async (request): Promise<StudyPlanningSummary> =>
    httpRequest<StudyPlanningSummary>(
      `/api/study-plans/preparations/${encodeURIComponent(request.preparationId)}/cycle/advance`,
      { method: "POST" },
    ),
  createSubject: async (request): Promise<SubjectSummary> =>
    httpRequest<SubjectSummary>("/api/study-plans/subjects", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  updateSubject: async (request): Promise<SubjectSummary> =>
    httpRequest<SubjectSummary>(`/api/study-plans/subjects/${encodeURIComponent(request.subjectId)}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: request.name,
        parentId: request.parentId,
      }),
    }),
  moveSubject: async (request): Promise<SubjectSummary> =>
    httpRequest<SubjectSummary>(`/api/study-plans/subjects/${encodeURIComponent(request.subjectId)}/move`, {
      method: "POST",
      body: JSON.stringify({ direction: request.direction }),
    }),
  reuseSubjectInPreparation: async (request): Promise<ReuseSubjectResult> => {
    return httpRequest<ReuseSubjectResult>("/api/study-plans/subjects/reuse", {
      method: "POST",
      body: JSON.stringify(request),
    });
  },
  setSubjectStudyStatus: async (request): Promise<SubjectSummary> =>
    httpRequest<SubjectSummary>(`/api/study-plans/subjects/${encodeURIComponent(request.subjectId)}`, {
      method: "PATCH",
      body: JSON.stringify({ studyStatus: request.status }),
    }),
  updateSubjectChecklist: async (request): Promise<void> => {
    await httpRequest(`/api/study-plans/subjects/${encodeURIComponent(request.subjectId)}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...(request.reviewDone !== undefined ? { reviewDone: request.reviewDone } : {}),
        ...(request.questionsDone !== undefined ? { questionsDone: request.questionsDone } : {}),
      }),
    });
  },
  archiveSubject: async (request): Promise<void> => {
    await httpRequest(`/api/study-plans/subjects/${encodeURIComponent(request.subjectId)}`, {
      method: "DELETE",
    });
  },

  // Daily Plan, Tasks, Sessions & Reviews
  getDailyPlan: async (date: string): Promise<DailyPlan> =>
    httpRequest<DailyPlan>(`/api/studies/daily-plan?date=${encodeURIComponent(date)}`),
  createStudyTask: async (request): Promise<void> => {
    await httpRequest("/api/studies/tasks", {
      method: "POST",
      body: JSON.stringify(request),
    });
  },
  skipStudyTask: async (request): Promise<void> => {
    await httpRequest(`/api/studies/tasks/${encodeURIComponent(request.taskId)}/skip`, {
      method: "POST",
    });
  },
  rescheduleStudyTask: async (request): Promise<void> => {
    await httpRequest(`/api/studies/tasks/${encodeURIComponent(request.taskId)}/reschedule`, {
      method: "PATCH",
      body: JSON.stringify({
        scheduledFor: request.scheduledFor,
      }),
    });
  },
  acceptStudyCycleAction: async (request): Promise<AcceptStudyCycleActionResult> =>
    httpRequest<AcceptStudyCycleActionResult>("/api/studies/cycle/accept", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  createManualStudy: async (request): Promise<CreateManualStudyResult> =>
    httpRequest<CreateManualStudyResult>("/api/studies/manual", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  correctStudySessionDuration: async (request) =>
    httpRequest(`/api/studies/sessions/${encodeURIComponent(request.sessionId)}/duration`, {
      method: "PATCH",
      body: JSON.stringify({
        effectiveSeconds: request.effectiveSeconds,
        reason: request.reason,
      }),
    }),
  startStudySession: async (request): Promise<StudySessionSummary> =>
    httpRequest<StudySessionSummary>(`/api/studies/tasks/${encodeURIComponent(request.taskId)}/start`, {
      method: "POST",
    }),
  pauseStudySession: async (request): Promise<StudySessionSummary> =>
    httpRequest<StudySessionSummary>(`/api/studies/sessions/${encodeURIComponent(request.sessionId)}/pause`, {
      method: "POST",
      body: JSON.stringify({ effectiveSeconds: request.effectiveSeconds }),
    }),
  resumeStudySession: async (request): Promise<StudySessionSummary> =>
    httpRequest<StudySessionSummary>(`/api/studies/sessions/${encodeURIComponent(request.sessionId)}/resume`, {
      method: "POST",
    }),
  heartbeatStudySession: async (request): Promise<StudySessionSummary> =>
    httpRequest<StudySessionSummary>(
      `/api/studies/sessions/${encodeURIComponent(request.sessionId)}/heartbeat`,
      { method: "POST" },
    ),
  saveStudySessionReflection: async (request): Promise<StudySessionSummary> =>
    httpRequest<StudySessionSummary>(
      `/api/studies/sessions/${encodeURIComponent(request.sessionId)}/reflection`,
      {
        method: "PATCH",
        body: JSON.stringify({
          summaryMarkdown: request.summaryMarkdown,
          difficulty: request.difficulty,
          nextSteps: request.nextSteps,
        }),
      },
    ),
  finishStudySession: async (request): Promise<FinishStudySessionResult> => {
    const ext = request as typeof request & {
      autoScheduleReviews?: boolean;
      pagesRead?: number | null;
      videoLessonsCount?: number | null;
    };
    return httpRequest<FinishStudySessionResult>(
      `/api/studies/sessions/${encodeURIComponent(request.sessionId)}/finish`,
      {
        method: "POST",
        body: JSON.stringify({
          effectiveSeconds: request.effectiveSeconds,
          pausedSeconds: request.pausedSeconds,
          taskStatus: request.taskStatus,
          difficulty: request.difficulty,
          category: request.category,
          stopPoint: request.stopPoint,
          summaryMarkdown: request.summaryMarkdown,
          nextSteps: request.nextSteps,
          reviewOn: request.reviewOn,
          ...(ext.autoScheduleReviews !== undefined ? { autoScheduleReviews: ext.autoScheduleReviews } : {}),
          ...(ext.pagesRead !== undefined ? { pagesRead: ext.pagesRead } : {}),
          ...(ext.videoLessonsCount !== undefined ? { videoLessonsCount: ext.videoLessonsCount } : {}),
        }),
      },
    );
  },
  completeStudyReview: async (request): Promise<CompleteStudyReviewResult> =>
    httpRequest<CompleteStudyReviewResult>(
      `/api/studies/reviews/${encodeURIComponent(request.reviewId)}/complete`,
      { method: "POST" },
    ),
  rescheduleStudyReview: async (request): Promise<StudyReviewSummary> =>
    httpRequest<StudyReviewSummary>(
      `/api/studies/reviews/${encodeURIComponent(request.reviewId)}/reschedule`,
      {
        method: "PATCH",
        body: JSON.stringify({ dueDate: request.dueDate }),
      },
    ),

  // Progress & Gamification
  getStudyProgress: async (request): Promise<StudyProgressSummary> =>
    httpRequest<StudyProgressSummary>(`/api/progress?asOfDate=${encodeURIComponent(request.asOfDate)}`),
  getStudyProgressWithPeriod: async (
    asOfDate: string,
    periodDays: 7 | 30 | 90 | "all",
  ): Promise<StudyProgressSummary & { periodAnalytics?: ProgressPeriodAnalytics }> =>
    httpRequest<StudyProgressSummary & { periodAnalytics?: ProgressPeriodAnalytics }>(
      `/api/progress?asOfDate=${encodeURIComponent(asOfDate)}&periodDays=${encodeURIComponent(String(periodDays))}`,
    ),
  getStudyRoutine: async (): Promise<StudyRoutineSettings> =>
    httpRequest<StudyRoutineSettings>("/api/study-routine"),
  saveStudyRoutine: async (request: Partial<StudyRoutineSettings>): Promise<StudyRoutineSettings> =>
    httpRequest<StudyRoutineSettings>("/api/study-routine", {
      method: "PUT",
      body: JSON.stringify(request),
    }),
  getExternalSimulations: async (): Promise<ExternalSimulationSummary[]> =>
    httpRequest<ExternalSimulationSummary[]>("/api/simulations/external"),
  createExternalSimulation: async (
    request: CreateExternalSimulationRequest,
  ): Promise<ExternalSimulationSummary> =>
    httpRequest<ExternalSimulationSummary>("/api/simulations/external", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  deleteExternalSimulation: async (id: string): Promise<void> => {
    await httpRequest(`/api/simulations/external/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
  getGamificationOverview: async (asOfDate?: string): Promise<GamificationOverview> =>
    httpRequest<GamificationOverview>(
      `/api/progress/gamification${asOfDate ? `?asOf=${encodeURIComponent(asOfDate)}` : ""}`,
    ),
  exportStudyProgressCsv: async () => unsupportedInWeb("Exportação CSV em pasta local"),

  // Questions & Notebooks
  getQuestions: async (request): Promise<QuestionSummary[]> => {
    const params = new URLSearchParams();
    if (request?.subjectId) params.set("subjectId", request.subjectId);
    if (request?.questionType) params.set("questionType", request.questionType);
    if (request?.status) params.set("status", request.status);
    if (request?.board) params.set("board", request.board);
    if (request?.examYear) params.set("examYear", String(request.examYear));
    if (request?.attemptStatus) params.set("attemptStatus", request.attemptStatus);
    if (request?.notebookId) params.set("notebookId", request.notebookId);
    if (request?.searchText) params.set("searchText", request.searchText);
    if (request?.limit) params.set("limit", String(request.limit));
    if (request?.offset) params.set("offset", String(request.offset));
    const qs = params.toString();
    return httpRequest<QuestionSummary[]>(`/api/questions${qs ? `?${qs}` : ""}`);
  },
  getQuestionPerformance: async (asOfDate?: string): Promise<QuestionPerformanceSummary> =>
    httpRequest<QuestionPerformanceSummary>(
      `/api/questions/performance${asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : ""}`,
    ),
  createQuestion: async (request): Promise<QuestionSummary> =>
    httpRequest<QuestionSummary>("/api/questions", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  createQuestionsBatch: async (requests): Promise<number> => {
    const created = await httpRequest<QuestionSummary[]>("/api/questions/batch", {
      method: "POST",
      body: JSON.stringify({ questions: requests }),
    });
    return created.length;
  },
  reviseQuestion: async (request): Promise<ReviseQuestionResult> => {
    const question = await httpRequest<QuestionSummary>(
      `/api/questions/${encodeURIComponent(request.questionId)}/revise`,
      {
        method: "PATCH",
        body: JSON.stringify({
          answerKey: request.answerKey,
          status: request.status,
        }),
      },
    );
    return { question, revision: null };
  },
  answerQuestion: async (request) =>
    httpRequest(`/api/questions/${encodeURIComponent(request.questionId)}/answer`, {
      method: "POST",
      body: JSON.stringify({
        selectedKey: request.selectedKey,
        confidence: request.confidence,
        elapsedSeconds: request.elapsedSeconds,
      }),
    }),
  getNotebooks: async (): Promise<NotebookSummary[]> => httpRequest<NotebookSummary[]>("/api/notebooks"),
  createNotebook: async (request): Promise<NotebookSummary> =>
    httpRequest<NotebookSummary>("/api/notebooks", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  getNotebookEntries: async (notebookId: string) =>
    httpRequest(`/api/notebooks/${encodeURIComponent(notebookId)}/entries`),
  setNotebookEntry: async (request): Promise<boolean> => {
    const res = await httpRequest<{ included: boolean }>(
      `/api/notebooks/${encodeURIComponent(request.notebookId)}/entries`,
      {
        method: "PUT",
        body: JSON.stringify({
          questionId: request.questionId,
          included: request.included,
          reason: request.reason,
          observation: request.observation,
        }),
      },
    );
    return res.included;
  },
  getExternalQuestionBatches: async () => [],
  createExternalQuestionBatch: async () => unsupportedInWeb("Registro de lote externo"),
  getQuestionAttachmentSources: async () => ({}),
  setQuestionContestRelation: async () => unsupportedInWeb("Vínculo questão-concurso"),
  previewQuestionImport: async () => unsupportedInWeb("Importação via arquivo local"),
  importQuestions: async () => unsupportedInWeb("Importação via arquivo local"),
  previewQuestionImportText: async (jsonText, options) => {
    const subjects = await fetchSubjectsBestEffort();
    const parsed = parseJsonQuestionBatch(
      jsonText,
      options?.fallbackSubjectId ?? null,
      options?.requireAnswerKey ?? false,
      subjects,
    );
    const validItems = parsed.validQuestions.map((entry) => ({
      index: entry.originalIndex,
      status: "valid" as const,
      questionType: entry.payload.questionType,
      statementPreview: entry.payload.statementMarkdown.slice(0, 120),
      answerKey: entry.payload.answerKey,
      subjectName: entry.subjectName,
      resolvedSubjectName: entry.resolvedSubjectName,
      board: entry.payload.board,
      examYear: entry.payload.examYear,
      issueMessage: null,
    }));
    const invalidItems = parsed.issues
      .filter((i) => i.kind === "invalid")
      .map((i) => ({
        index: i.index,
        status: "invalid" as const,
        questionType: null,
        statementPreview: "",
        answerKey: null,
        subjectName: null,
        resolvedSubjectName: null,
        board: null,
        examYear: null,
        issueMessage: i.message,
      }));
    return {
      schemaVersion: 1,
      total: parsed.totalItems,
      valid: parsed.validQuestions.length,
      invalid: invalidItems.length,
      duplicates: 0,
      missingAnswerKey: parsed.missingAnswerKeyCount,
      fileHash: `web-${jsonText.length}`,
      unmatchedSubjects: parsed.unmatchedSubjects,
      issues: parsed.issues,
      items: [...validItems, ...invalidItems].sort((a, b) => a.index - b.index),
    };
  },
  importQuestionsText: async (jsonText, _expectedFileHash, options) => {
    const subjects = await fetchSubjectsBestEffort();
    const parsed = parseJsonQuestionBatch(
      jsonText,
      options?.fallbackSubjectId ?? null,
      options?.requireAnswerKey ?? false,
      subjects,
    );
    let imported = 0;
    const payloads = parsed.validQuestions.map((entry) => entry.payload);
    // Respect backend @ArrayMaxSize(200) by chunking large imports
    for (let offset = 0; offset < payloads.length; offset += 200) {
      const chunk = payloads.slice(offset, offset + 200);
      const created = await httpRequest<QuestionSummary[]>("/api/questions/batch", {
        method: "POST",
        body: JSON.stringify({ questions: chunk }),
      });
      imported += created.length;
    }
    return {
      imported,
      skippedDuplicates: 0,
      skippedInvalid: parsed.issues.filter((i) => i.kind === "invalid").length,
    };
  },
  exportQuestions: async () => unsupportedInWeb("Exportação de questões para pasta local"),

  // Simulations
  getSimulations: async (): Promise<SimulationSummary[]> =>
    httpRequest<SimulationSummary[]>("/api/simulations"),
  getSimulation: async (simulationId: string): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>(`/api/simulations/${encodeURIComponent(simulationId)}`),
  getSimulationResult: async (simulationId: string): Promise<SimulationResult> =>
    httpRequest<SimulationResult>(`/api/simulations/${encodeURIComponent(simulationId)}/result`),
  createSimulation: async (request): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>("/api/simulations", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  startSimulation: async (simulationId: string): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>(`/api/simulations/${encodeURIComponent(simulationId)}/start`, {
      method: "POST",
    }),
  pauseSimulation: async (simulationId: string): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>(`/api/simulations/${encodeURIComponent(simulationId)}/pause`, {
      method: "POST",
    }),
  resumeSimulation: async (simulationId: string): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>(`/api/simulations/${encodeURIComponent(simulationId)}/resume`, {
      method: "POST",
    }),
  answerSimulation: async (request): Promise<SimulationDetail> =>
    httpRequest<SimulationDetail>(`/api/simulations/${encodeURIComponent(request.simulationId)}/answer`, {
      method: "POST",
      body: JSON.stringify({
        questionId: request.questionId,
        selectedKey: request.selectedKey,
        elapsedSeconds: request.elapsedSeconds,
      }),
    }),
  finishSimulation: async (simulationId: string): Promise<SimulationResult> =>
    httpRequest<SimulationResult>(`/api/simulations/${encodeURIComponent(simulationId)}/finish`, {
      method: "POST",
    }),

  // Notes & Materials
  getNotes: async (): Promise<NoteSummary[]> => httpRequest<NoteSummary[]>("/api/notes"),
  saveNote: async (request): Promise<NoteSummary> =>
    httpRequest<NoteSummary>("/api/notes", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  deleteNote: async (id: string): Promise<void> =>
    httpRequest<void>(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getMaterials: async (): Promise<MaterialSummary[]> => httpRequest<MaterialSummary[]>("/api/materials"),
  registerMaterialLink: async (request): Promise<MaterialSummary> =>
    httpRequest<MaterialSummary>("/api/materials/links", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  updateMaterialPage: async (request): Promise<MaterialSummary> =>
    httpRequest<MaterialSummary>(`/api/materials/${encodeURIComponent(request.materialId)}/page`, {
      method: "PATCH",
      body: JSON.stringify({ currentPage: request.page }),
    }),
  setMaterialTags: async (request): Promise<MaterialSummary> =>
    httpRequest<MaterialSummary>(`/api/materials/${encodeURIComponent(request.materialId)}/tags`, {
      method: "PATCH",
      body: JSON.stringify({ tags: request.tags }),
    }),
  setMaterialSubjects: async (request): Promise<MaterialSummary> =>
    httpRequest<MaterialSummary>(`/api/materials/${encodeURIComponent(request.materialId)}/subjects`, {
      method: "PATCH",
      body: JSON.stringify({ subjectIds: request.subjectIds }),
    }),
  deleteMaterial: async (materialId: string): Promise<number> =>
    httpRequest<number>(`/api/materials/${encodeURIComponent(materialId)}`, { method: "DELETE" }),
  importMaterial: async () => unsupportedInWeb("Upload binário de PDF (configure storage S3/R2)"),
  getMaterialSource: async () => unsupportedInWeb("Leitura binária de arquivo local"),
  openMaterial: async (request) => {
    const materials = await httpRequest<MaterialSummary[]>("/api/materials");
    const found = materials.find((m) => m.id === request.materialId);
    if (found?.sourceUrl) {
      window.open(found.sourceUrl, "_blank", "noopener,noreferrer");
    }
  },

  // Flashcards
  getFlashcards: async (asOf: string, offset = 0): Promise<FlashcardSummary[]> =>
    httpRequest<FlashcardSummary[]>(`/api/flashcards?asOf=${encodeURIComponent(asOf)}&offset=${offset}`),
  createFlashcard: async (request): Promise<FlashcardSummary> =>
    httpRequest<FlashcardSummary>("/api/flashcards", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  updateFlashcard: async (request): Promise<FlashcardSummary> =>
    httpRequest<FlashcardSummary>(`/api/flashcards/${encodeURIComponent(request.id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        front: request.front,
        back: request.back,
        subjectId: request.subjectId,
      }),
    }),
  deleteFlashcard: async (id: string): Promise<void> =>
    httpRequest<void>(`/api/flashcards/${encodeURIComponent(id)}`, { method: "DELETE" }),
  reviewFlashcard: async (request): Promise<FlashcardSummary> =>
    httpRequest<FlashcardSummary>(`/api/flashcards/${encodeURIComponent(request.id)}/review`, {
      method: "POST",
      body: JSON.stringify({
        rating: request.rating,
        today: request.today,
        operationId: request.operationId,
      }),
    }),

  // Discursives
  getDiscursiveQuestions: async (): Promise<DiscursiveQuestionSummary[]> =>
    httpRequest<DiscursiveQuestionSummary[]>("/api/discursives"),
  createDiscursiveQuestion: async (request): Promise<DiscursiveQuestionSummary> =>
    httpRequest<DiscursiveQuestionSummary>("/api/discursives", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  updateDiscursiveQuestion: async (request): Promise<DiscursiveQuestionSummary> => {
    const { id, ...payload } = request;
    return httpRequest<DiscursiveQuestionSummary>(`/api/discursives/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  deleteDiscursiveQuestion: async (id: string): Promise<void> =>
    httpRequest<void>(`/api/discursives/${encodeURIComponent(id)}`, { method: "DELETE" }),
  answerDiscursiveQuestion: async (request) =>
    httpRequest(`/api/discursives/${encodeURIComponent(request.questionId)}/answer`, {
      method: "POST",
      body: JSON.stringify({
        responseMarkdown: request.responseMarkdown,
        selfAssessment: request.selfAssessment,
        elapsedSeconds: request.elapsedSeconds,
      }),
    }),

  // Contests (Explore)
  getManualContests: async (): Promise<ManualContestSummary[]> =>
    httpRequest<ManualContestSummary[]>("/api/contests/manual"),
  saveManualContest: async (request): Promise<ManualContestSummary> =>
    httpRequest<ManualContestSummary>("/api/contests/manual", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  setManualContestFavorite: async (request): Promise<ManualContestSummary> =>
    httpRequest<ManualContestSummary>(
      `/api/contests/manual/${encodeURIComponent(request.contestId)}/favorite`,
      {
        method: "PATCH",
        body: JSON.stringify({ isFavorite: request.isFavorite }),
      },
    ),
  setManualContestNotice: async () => unsupportedInWeb("Vínculo de edital em arquivo local"),
  getOnlineContests: async () => ({
    opportunities: [],
    source: {
      sourceName: "Catálogo Web",
      sourceUrl: "",
      status: "idle" as const,
      lastAttemptedAt: null,
      lastSuccessfulAt: null,
      lastError: null,
    },
  }),
  refreshOnlineContests: async () => unsupportedInWeb("Busca online de concursos"),
  setOnlineContestFavorite: async () => unsupportedInWeb("Favoritar concurso online"),
  saveOnlineContestNotice: async () => unsupportedInWeb("Salvar edital online"),
  getInterestProfile: async (): Promise<InterestProfile> =>
    httpRequest<InterestProfile>("/api/interest-profile"),
  saveInterestProfile: async (request): Promise<InterestProfile> =>
    httpRequest<InterestProfile>("/api/interest-profile", {
      method: "PUT",
      body: JSON.stringify(request),
    }),

  // Legacy desktop backup/sync stubs (no-op / explicit error)
  getBackupSettings: async () => unsupportedInWeb("Backup local em pasta"),
  createWorkspaceBackup: async () => unsupportedInWeb("Backup local em pasta"),
  inspectWorkspaceBackup: async () => unsupportedInWeb("Inspeção de backup local"),
  restoreWorkspaceBackup: async () => unsupportedInWeb("Restauração de backup local"),
  exportWorkspaceData: async () => unsupportedInWeb("Exportação local em pasta"),
  getSyncDestinationSettings: async () => unsupportedInWeb("Sincronização por pasta local"),
  configureSyncDestination: async () => unsupportedInWeb("Sincronização por pasta local"),
  getWorkspaceRevisions: async () => [],
  createWorkspaceRevision: async () => unsupportedInWeb("Revisão por pasta local"),
  publishWorkspaceRevision: async () => unsupportedInWeb("Publicação em pasta local"),
  publishConfiguredWorkspaceRevision: async () => unsupportedInWeb("Publicação em pasta local"),
  restoreWorkspaceRevision: async () => unsupportedInWeb("Restauração de revisão local"),
};
