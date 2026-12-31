import { useEffect, useState, type FormEvent } from "react";
import {
  createPreparation,
  createStudyTask,
  createSubject,
  updateSubject,
  moveSubject,
  archiveSubject,
  getStudyPlanning,
  getMaterials,
  importMaterial,
  pickMaterialFile,
  pickPdfFile,
  getDesktopErrorMessage,
  savePreparationExamConfig,
  setPrimaryPreparation,
  setSubjectStudyStatus,
  updateSubjectChecklist,
} from "../../shared/api";
import type {
  MaterialSummary,
  PreparationSummary,
  StudyPlan,
  StudyPlanningSummary,
  SubjectStudyStatus,
  SubjectSummary,
} from "../../shared/desktop/contracts";
import { StudyCyclePanel } from "./StudyCyclePanel";
import { NoticeStructureExtractor } from "./NoticeStructureExtractor";
import { SubjectReusePanel } from "./SubjectReusePanel";
import { NoticeComparisonPanel } from "./NoticeComparisonPanel";
import { dateKeyForTimezone } from "../../shared/date";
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

type PlanViewProps = {
  timezone: string;
  plan: StudyPlan | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onPlanChanged: () => void;
  onOpenToday: () => void;
  entryAction: "preparation" | "subject" | "task" | null;
  onEntryActionHandled: () => void;
  taskPreparationIdsToday: string[];
};

type ActiveModal = "none" | "preparation" | "subject" | "task";

export function PlanView({
  timezone,
  plan,
  isLoading,
  error,
  onRetry,
  onPlanChanged,
  onOpenToday,
  entryAction,
  onEntryActionHandled,
  taskPreparationIdsToday,
}: PlanViewProps) {
  const [selectedPreparationId, setSelectedPreparationId] = useState("");
  const [activeModal, setActiveModal] = useState<ActiveModal>("none");

  useEffect(() => {
    if (!entryAction) return;
    setFormError(null);
    setActiveModal(entryAction);
    onEntryActionHandled();
  }, [entryAction, onEntryActionHandled]);

  useEffect(() => {
    if (activeModal === "none") return;
    const frame = window.requestAnimationFrame(() => {
      const form = document.getElementById("plan-action-form");
      form?.focus({ preventScroll: true });
      form?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeModal]);

  // Preparation form state
  const [preparationName, setPreparationName] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState("");
  const [board, setBoard] = useState("");
  const [examDate, setExamDate] = useState("");
  const [makePrimary, setMakePrimary] = useState(true);

  // Subject form state
  const [subjectName, setSubjectName] = useState("");
  const [subjectParentId, setSubjectParentId] = useState("");
  const [expandedSubjectId, setExpandedSubjectId] = useState<string | null>(null);
  const [optimisticChecklist, setOptimisticChecklist] = useState<
    Record<string, { reviewDone?: boolean; questionsDone?: boolean }>
  >({});
  const [updatingChecklistKeys, setUpdatingChecklistKeys] = useState<Record<string, boolean>>({});
  const toggleSubjectFlag = async (subject: SubjectSummary, flag: "reviewDone" | "questionsDone") => {
    const lockKey = `${subject.id}:${flag}`;
    if (updatingChecklistKeys[lockKey]) return;
    const currentValue = optimisticChecklist[subject.id]?.[flag] ?? Boolean(subject[flag]);
    const nextValue = !currentValue;
    setUpdatingChecklistKeys((prev) => ({ ...prev, [lockKey]: true }));
    setOptimisticChecklist((prev) => ({
      ...prev,
      [subject.id]: { ...prev[subject.id], [flag]: nextValue },
    }));
    setSubjectActionError(null);
    try {
      await updateSubjectChecklist({
        subjectId: subject.id,
        [flag]: nextValue,
      });
      onPlanChanged();
    } catch (operationError: unknown) {
      setSubjectActionError(getDesktopErrorMessage(operationError));
    } finally {
      setUpdatingChecklistKeys((prev) => {
        const next = { ...prev };
        delete next[lockKey];
        return next;
      });
      setOptimisticChecklist((prev) => {
        const entry = prev[subject.id];
        if (!entry) return prev;
        const { [flag]: _, ...restFlags } = entry;
        const next = { ...prev };
        if (Object.keys(restFlags).length === 0) {
          delete next[subject.id];
        } else {
          next[subject.id] = restFlags;
        }
        return next;
      });
    }
  };
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editingSubjectName, setEditingSubjectName] = useState("");
  const [editingParentId, setEditingParentId] = useState("");
  const [subjectActionError, setSubjectActionError] = useState<string | null>(null);
  const [subjectActionMessage, setSubjectActionMessage] = useState<string | null>(null);
  const [pendingSubjectId, setPendingSubjectId] = useState<string | null>(null);

  // Task form state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskObjective, setTaskObjective] = useState("");
  const [taskMinutes, setTaskMinutes] = useState("45");
  const [taskDate, setTaskDate] = useState(() => dateKeyForTimezone(timezone));
  const [taskSubjectId, setTaskSubjectId] = useState("");
  const [taskMaterialId, setTaskMaterialId] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [planTab, setPlanTab] = useState<"subjects" | "cycle" | "rules">("subjects");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [subjectStatusError, setSubjectStatusError] = useState<string | null>(null);
  const [updatingSubjectId, setUpdatingSubjectId] = useState<string | null>(null);
  const [studyPlanning, setStudyPlanning] = useState<StudyPlanningSummary | null>(null);
  const [studyPlanningError, setStudyPlanningError] = useState<string | null>(null);
  const [materials, setMaterials] = useState<MaterialSummary[]>([]);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [importingMaterialFor, setImportingMaterialFor] = useState<"reference" | "task" | null>(null);
  const [referenceMaterialId, setReferenceMaterialId] = useState("");
  const [referenceDocumentStatus, setReferenceDocumentStatus] = useState<PreparationSummary["referenceDocumentStatus"]>("reference");
  const [examRulesMarkdown, setExamRulesMarkdown] = useState("");
  const [examWeights, setExamWeights] = useState<Record<string, string>>({});
  const [examConfigError, setExamConfigError] = useState<string | null>(null);
  const [examConfigMessage, setExamConfigMessage] = useState<string | null>(null);
  const [isSavingExamConfig, setIsSavingExamConfig] = useState(false);
  const [primaryError, setPrimaryError] = useState<string | null>(null);
  const [primaryMessage, setPrimaryMessage] = useState<string | null>(null);
  const [isSettingPrimary, setIsSettingPrimary] = useState(false);

  const currentPlan: StudyPlan = plan ?? { preparations: [], subjects: [], subjectCoverage: [] };
  const selectedPreparation =
    currentPlan.preparations.find((prep) => prep.id === selectedPreparationId) ||
    currentPlan.preparations.find((prep) => prep.isPrimary) ||
    currentPlan.preparations[0];
  const primaryPreparation = selectedPreparation;
  const hasTaskToday = Boolean(selectedPreparation && taskPreparationIdsToday.includes(selectedPreparation.id));
  const subjects = currentPlan.subjects.filter(
    (subj) => !selectedPreparation || subj.preparationId === selectedPreparation.id,
  );
  const effectiveTaskSubjectId = taskSubjectId || (subjects.length === 1 ? subjects[0].id : "");
  // Keep the quick-start prompt only until this preparation has a task today;
  // the normal plan controls remain visible after the first study is scheduled.
  const isStarterPlanComplete = Boolean(hasTaskToday);
  const hasTaskAdjustments = Boolean(taskSubjectId || taskMaterialId || taskObjective || taskDate !== dateKeyForTimezone(timezone));
  const orderedSubjects = orderSubjectsByHierarchy(subjects);
  const subjectCoverage = currentPlan.subjectCoverage.find(
    (coverage) => coverage.preparationId === selectedPreparation?.id,
  );
  const totalSubjects = subjectCoverage?.totalSubjects ?? 0;
  const startedSubjects = subjectCoverage?.startedSubjects ?? 0;
  const completedSubjects = subjectCoverage?.completedSubjects ?? 0;
  const coveragePercent = totalSubjects > 0
    ? Math.round((completedSubjects / totalSubjects) * 100)
    : 0;
  const examDateLabel = formatExamDate(selectedPreparation?.examDate ?? null);
  const examCountdownLabel = formatExamCountdown(selectedPreparation?.examDate ?? null, timezone);

  useEffect(() => {
    const preparationId = selectedPreparation?.id;
    if (!preparationId) {
      setStudyPlanning(null);
      setStudyPlanningError(null);
      return;
    }

    let cancelled = false;
    setStudyPlanningError(null);
    void getStudyPlanning({ preparationId })
      .then((planning) => {
        if (!cancelled) setStudyPlanning(planning);
      })
      .catch((planningError: unknown) => {
        if (!cancelled) setStudyPlanningError(getDesktopErrorMessage(planningError));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPreparation?.id, plan]);

  useEffect(() => {
    let cancelled = false;
    void getMaterials()
      .then((loadedMaterials) => {
        if (!cancelled) {
          setMaterials(loadedMaterials);
          setMaterialsError(null);
        }
      })
      .catch((materialError: unknown) => {
        if (!cancelled) setMaterialsError(getDesktopErrorMessage(materialError));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const examConfigSignature = [
    selectedPreparation?.id ?? "",
    selectedPreparation?.referenceMaterialId ?? "",
    selectedPreparation?.referenceDocumentStatus ?? "reference",
    selectedPreparation?.examRulesMarkdown ?? "",
    ...subjects.map((subject) => `${subject.id}:${subject.examWeight ?? ""}`),
  ].join("|");

  useEffect(() => {
    setReferenceMaterialId(selectedPreparation?.referenceMaterialId ?? "");
    setReferenceDocumentStatus(selectedPreparation?.referenceDocumentStatus ?? "reference");
    setExamRulesMarkdown(selectedPreparation?.examRulesMarkdown ?? "");
    setExamWeights(
      Object.fromEntries(
        subjects.map((subject) => [subject.id, subject.examWeight?.toString() ?? ""]),
      ),
    );
    setExamConfigError(null);
  }, [examConfigSignature]);

  useEffect(() => {
    setExamConfigMessage(null);
    setTaskSubjectId("");
    setSubjectParentId("");
    setEditingSubjectId(null);
  }, [selectedPreparation?.id]);

  const handleSubjectStudyStatusChange = async (
    subjectId: string,
    status: SubjectStudyStatus,
  ) => {
    setSubjectStatusError(null);
    setUpdatingSubjectId(subjectId);
    try {
      await setSubjectStudyStatus({ subjectId, status });
      onPlanChanged();
    } catch (operationError: unknown) {
      setSubjectStatusError(getDesktopErrorMessage(operationError));
    } finally {
      setUpdatingSubjectId(null);
    }
  };

  const handleUpdateSubject = async (subject: SubjectSummary) => {
    setSubjectActionError(null);
    setSubjectActionMessage(null);
    setPendingSubjectId(subject.id);
    try {
      await updateSubject({
        subjectId: subject.id,
        name: editingSubjectName,
        parentId: editingParentId || null,
      });
      setEditingSubjectId(null);
      setSubjectActionMessage("Assunto e posição atualizados no Plano.");
      onPlanChanged();
    } catch (operationError: unknown) {
      setSubjectActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingSubjectId(null);
    }
  };

  const handleMoveSubject = async (subject: SubjectSummary, direction: "up" | "down") => {
    setSubjectActionError(null);
    setSubjectActionMessage(null);
    setPendingSubjectId(subject.id);
    try {
      await moveSubject({ subjectId: subject.id, direction });
      setSubjectActionMessage("Ordem dos assuntos atualizada no Plano.");
      onPlanChanged();
    } catch (operationError: unknown) {
      setSubjectActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingSubjectId(null);
    }
  };

  const handleArchiveSubject = async (subject: SubjectSummary) => {
    const descendantCount = subjects.filter((item) => isDescendantOf(subjects, item, subject.id)).length;
    if (!window.confirm(
      `Excluir ${subject.name}${descendantCount ? ` e ${descendantCount} subassunto(s)` : ""} da lista? Estudos e histórico já registrados serão preservados.`,
    )) return;
    setSubjectActionError(null);
    setSubjectActionMessage(null);
    setPendingSubjectId(subject.id);
    try {
      await archiveSubject({ subjectId: subject.id });
      setEditingSubjectId(null);
      setSubjectActionMessage("Disciplina removida da lista. Os estudos e o histórico foram preservados.");
      onPlanChanged();
    } catch (operationError: unknown) {
      setSubjectActionError(getDesktopErrorMessage(operationError));
    } finally {
      setPendingSubjectId(null);
    }
  };

  const handleSetPrimary = async () => {
    if (!selectedPreparation || selectedPreparation.isPrimary) return;
    setPrimaryError(null);
    setPrimaryMessage(null);
    setIsSettingPrimary(true);
    try {
      await setPrimaryPreparation({ preparationId: selectedPreparation.id });
      setPrimaryMessage(`${selectedPreparation.name} agora é a preparação principal.`);
      onPlanChanged();
    } catch (operationError: unknown) {
      setPrimaryError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSettingPrimary(false);
    }
  };

  const handlePreparationSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!preparationName.trim()) {
      setFormError("Informe o nome do concurso / preparação.");
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const created = await createPreparation({
        name: preparationName,
        organization: organization || null,
        role: role || null,
        board: board || null,
        examDate: examDate || null,
        makePrimary,
      });
      setSelectedPreparationId(created.id);
      setPreparationName("");
      setOrganization("");
      setRole("");
      setBoard("");
      setExamDate("");
      setActiveModal("none");
      setSubjectActionMessage("Concurso salvo em Plano.");
      onPlanChanged();
    } catch (err: unknown) {
      setFormError(getDesktopErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubjectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim()) {
      setFormError("Informe o nome da disciplina.");
      return;
    }
    if (!selectedPreparation) {
      setFormError("Crie uma preparação primeiro.");
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      await createSubject({
        preparationId: selectedPreparation.id,
        name: subjectName,
        parentId: subjectParentId || null,
      });
      setSubjectName("");
      setSubjectParentId("");
      setActiveModal("none");
      setSubjectActionMessage(`Disciplina salva em Plano: ${subjectName.trim()}.`);
      onPlanChanged();
    } catch (err: unknown) {
      setFormError(getDesktopErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTaskSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setFormError("Informe o título da tarefa.");
      return;
    }
    setFormError(null);
    if (!taskDate.trim()) {
      setFormError("Informe a data para agendar o estudo.");
      return;
    }
    const parsedMinutes = Number(taskMinutes);
    if (!Number.isInteger(parsedMinutes) || parsedMinutes < 1 || parsedMinutes > 1440) {
      setFormError("Informe uma duração entre 1 e 1440 minutos.");
      return;
    }
    setIsSubmitting(true);
    try {
      let targetPreparation = selectedPreparation;
      if (!targetPreparation) {
        targetPreparation = await createPreparation({
          name: "Meus estudos",
          organization: null,
          role: null,
          board: null,
          examDate: null,
          makePrimary: true,
        });
        setSelectedPreparationId(targetPreparation.id);
        onPlanChanged();
      }
      const validSubjectId =
        effectiveTaskSubjectId && subjects.some((item) => item.id === effectiveTaskSubjectId)
          ? effectiveTaskSubjectId
          : null;
      await createStudyTask({
        preparationId: targetPreparation.id,
        subjectId: validSubjectId,
        materialId: taskMaterialId || null,
        title: taskTitle,
        objective: taskObjective || null,
        plannedMinutes: parsedMinutes,
        scheduledFor: taskDate,
      });
      setTaskTitle("");
      setTaskObjective("");
      setTaskMaterialId("");
      const scheduledDate = taskDate;
      setTaskDate(dateKeyForTimezone(timezone));
      setActiveModal("none");
      const isToday = scheduledDate === dateKeyForTimezone(timezone);
      setSubjectActionMessage(
        isToday
          ? selectedPreparation
            ? "Estudo adicionado a Hoje. Você já pode começar por lá."
            : "Estudo adicionado a Hoje em Meus estudos. Você já pode começar por lá."
          : `Estudo agendado para ${scheduledDate}.`,
      );
      onPlanChanged();
    } catch (err: unknown) {
      setFormError(getDesktopErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExamConfigSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedPreparation) {
      setExamConfigError("Crie uma preparação primeiro.");
      return;
    }

    const subjectExamWeights: Array<{ subjectId: string; examWeight: number | null }> = [];
    for (const subject of subjects) {
      const rawWeight = examWeights[subject.id]?.trim() ?? "";
      if (!rawWeight) {
        subjectExamWeights.push({ subjectId: subject.id, examWeight: null });
        continue;
      }
      const examWeight = Number(rawWeight);
      if (!Number.isFinite(examWeight) || examWeight <= 0) {
        setExamConfigError(`Informe um peso maior que zero para ${subject.name}.`);
        return;
      }
      subjectExamWeights.push({ subjectId: subject.id, examWeight });
    }

    setExamConfigError(null);
    setExamConfigMessage(null);
    setIsSavingExamConfig(true);
    try {
      await savePreparationExamConfig({
        preparationId: selectedPreparation.id,
        referenceMaterialId: referenceMaterialId || null,
        referenceDocumentStatus,
        examRulesMarkdown: examRulesMarkdown.trim() || null,
        subjectExamWeights,
      });
      setExamConfigMessage("Documento, classificação, regras e pesos salvos no Plano.");
      onPlanChanged();
    } catch (configError: unknown) {
      setExamConfigError(getDesktopErrorMessage(configError));
    } finally {
      setIsSavingExamConfig(false);
    }
  };

  const importMaterialHere = async (target: "reference" | "task") => {
    if (importingMaterialFor) return;
    setImportingMaterialFor(target);
    setMaterialsError(null);
    try {
      const sourcePath = target === "reference" ? await pickPdfFile() : await pickMaterialFile();
      if (!sourcePath) return;
      const imported = await importMaterial({
        sourcePath,
        subjectId: target === "task" ? effectiveTaskSubjectId || null : null,
      });
      if (target === "reference" && imported.mimeType !== "application/pdf") {
        throw new Error("Selecione um edital em PDF.");
      }
      setMaterials((current) => [imported, ...current.filter((item) => item.id !== imported.id)]);
      if (target === "reference") {
        setReferenceMaterialId(imported.id);
        setReferenceDocumentStatus("reference");
        setExamConfigMessage("PDF importado e selecionado. Salve a configuração abaixo para vinculá-lo à preparação.");
        setExamConfigError(null);
      } else {
        setTaskMaterialId(imported.id);
        setFormError(null);
      }
    } catch (cause: unknown) {
      if (target === "reference") setExamConfigError(getDesktopErrorMessage(cause));
      else setFormError(getDesktopErrorMessage(cause));
    } finally { setImportingMaterialFor(null); }
  };

  if (isLoading && !plan) {
    return (
      <div className="grid min-h-[360px] place-items-center text-center p-8">
        <div className="grid justify-items-center gap-3">
          <div className="size-8 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-muted">Carregando plano de estudos...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {error && (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600">
          <span>{error}</span>
          <button className={buttonSecondaryClass} type="button" onClick={onRetry}>
            Tentar novamente
          </button>
        </div>
      )}

      {subjectStatusError && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
          {subjectStatusError}
        </p>
      )}
      {subjectActionError && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
          {subjectActionError}
        </p>
      )}
      {subjectActionMessage && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300" role="status">
          {subjectActionMessage}
          {subjectActionMessage.startsWith("Estudo adicionado a Hoje") && (
            <button type="button" className="ml-2 font-bold underline" onClick={onOpenToday}>Ir para Hoje</button>
          )}
        </p>
      )}
      {primaryError && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">{primaryError}</p>}
      {primaryMessage && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300" role="status">{primaryMessage}</p>}

      {/* 1. Hero Header Banner */}
      <section className="glass-hero relative z-20 rounded-3xl p-6 text-white shadow-xl lg:p-8 border border-white/12">
        <div className="relative z-10 grid gap-4 max-w-3xl">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-blue-500/20 border border-blue-400/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-blue-300 backdrop-blur-xs">
              Plano de estudo
            </span>
            {currentPlan.preparations.length > 1 ? (
              <select
                value={selectedPreparation?.id || ""}
                onChange={(e) => setSelectedPreparationId(e.target.value)}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs cursor-pointer focus:outline-none"
              >
                {currentPlan.preparations.map((p) => (
                  <option key={p.id} value={p.id} className="text-slate-900 bg-white">
                    Preparação: {p.name} {p.role ? `· Cargo: ${p.role}` : ""} {p.isPrimary ? "★" : ""}
                  </option>
                ))}
              </select>
            ) : primaryPreparation ? (
              <span className="text-xs font-medium text-slate-300/85">
                Preparação: {primaryPreparation.name} {primaryPreparation.role ? `· Cargo: ${primaryPreparation.role}` : ""}
              </span>
            ) : null}
            {selectedPreparation?.board && (
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100">
                Banca: {selectedPreparation.board}
              </span>
            )}
          </div>

          <div>
            <h2 className="font-heading text-2xl lg:text-3xl font-bold leading-tight tracking-tight text-white">
              Seu plano de estudo
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-200/85 max-w-2xl text-pretty">
              {isStarterPlanComplete
                ? "Organize suas disciplinas e agende os próximos estudos. Ajustes do ciclo e do edital são opcionais."
                : "Agende o próximo estudo. Tema e duração bastam; edital, pesos e ciclo podem esperar."}
            </p>
          </div>

          {/* Action Bar */}
          {selectedPreparation && <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setSubjectParentId("");
                setActiveModal("subject");
              }}
              className={buttonPrimaryClass}
            >
              + Nova Disciplina
            </button>
            {isStarterPlanComplete && <button
              type="button"
              onClick={() => {
                setFormError(null);
                setActiveModal("task");
              }}
              className={buttonSecondaryClass}
            >
              + Agendar estudo
            </button>}
            <details className="relative z-30">
              <summary className={`${buttonOutlineLightClass} cursor-pointer list-none`}>Gerenciar preparações</summary>
              <div className="absolute left-0 top-full z-30 mt-2 grid min-w-56 gap-1 rounded-xl border border-line bg-card p-2 text-ink shadow-xl">
                <button type="button" onClick={() => {
                  setFormError(null);
                  setMakePrimary(!selectedPreparation);
                  setActiveModal("preparation");
                }} className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper">+ Adicionar outro concurso</button>
                {selectedPreparation && !selectedPreparation.isPrimary && (
                  <button type="button" onClick={() => void handleSetPrimary()} disabled={isSettingPrimary}
                    className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper disabled:opacity-50">
                    {isSettingPrimary ? "Alternando..." : "Tornar esta preparação principal"}
                  </button>
                )}
              </div>
            </details>
          </div>}
        </div>
      </section>

      {!isStarterPlanComplete && <section className="rounded-2xl border border-blue-500/25 bg-card p-5 shadow-xs lg:p-6" aria-labelledby="plan-start-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>Comece por aqui</Eyebrow>
            <h3 id="plan-start-title" className="mt-1 font-heading text-lg font-bold text-ink">Agende seu próximo estudo</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">Informe o tema e a duração. Você pode escolher disciplina, material e roteiro depois.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="button" className={`${buttonPrimaryClass} text-xs`} onClick={() => {
            setFormError(null);
            setActiveModal("task");
          }}>
            Agendar estudo
          </button>
          {!selectedPreparation && <button type="button" className={`${buttonSecondaryClass} text-xs`} onClick={() => {
            setFormError(null);
            setMakePrimary(true);
            setActiveModal("preparation");
          }}>Adicionar concurso (opcional)</button>}
          {selectedPreparation && subjects.length === 0 && <button type="button" className={`${buttonSecondaryClass} text-xs`} onClick={() => {
            setFormError(null);
            setSubjectParentId("");
            setActiveModal("subject");
          }}>Adicionar disciplina (opcional)</button>}
        </div>
      </section>}

      {/* Informações de acompanhamento ficam disponíveis sem disputar foco com as ações. */}
      <details className="rounded-2xl border border-line bg-card shadow-xs">
        <summary className="cursor-pointer list-none p-4 font-semibold text-ink marker:hidden">
          <span className="block text-sm">Resumo do plano</span>
          <span className="mt-1 block text-xs font-normal text-muted">Progresso, data da prova e disciplinas cadastradas</span>
        </summary>
        <div className="grid grid-cols-1 gap-3 border-t border-line p-4 sm:grid-cols-3 lg:gap-4">
        <div className="glass-card rounded-2xl p-4 shadow-xs hover:border-blue-500/40 hover:-translate-y-0.5 transition-all duration-150 ease-out cursor-default">
          <p className="text-xs font-semibold text-muted">Assuntos marcados como concluídos</p>
          <p className="mt-1 font-heading text-xl font-extrabold text-ink">
            {totalSubjects > 0 ? `${completedSubjects} / ${totalSubjects}` : "Sem itens"}
          </p>
          {totalSubjects > 0 && (
            <div
              className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-paper-deep"
              role="progressbar"
              aria-label="Cobertura de teoria concluída"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={coveragePercent}
            >
              <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${coveragePercent}%` }} />
            </div>
          )}
          <p className="mt-2 text-[11px] font-medium text-muted">
            {totalSubjects > 0
              ? `${coveragePercent}% concluído · ${startedSubjects} iniciado(s)`
              : "Cadastre disciplinas e assuntos para iniciar a cobertura."}
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-muted">
            Acompanhe o que já estudou; este número não mede seu domínio do conteúdo.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4 shadow-xs hover:border-blue-500/40 hover:-translate-y-0.5 transition-all duration-150 ease-out cursor-default">
          <p className="text-xs font-semibold text-muted">Previsão da Prova</p>
          <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">{examDateLabel}</p>
          <p className="mt-2 text-[11px] font-medium text-orange-600 dark:text-orange-400">{examCountdownLabel}</p>
        </div>

        <div className="glass-card rounded-2xl p-4 shadow-xs hover:border-blue-500/40 hover:-translate-y-0.5 transition-all duration-150 ease-out cursor-default">
          <p className="text-xs font-semibold text-muted">Disciplinas cadastradas</p>
          <p className="mt-1 font-heading text-xl font-extrabold text-ink tabular-nums">
            {subjects.length} Disciplinas
          </p>
          <p className="mt-2 text-[11px] text-muted">Neste concurso</p>
        </div>
        </div>
      </details>

      {selectedPreparation && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2 shadow-xs" role="tablist" aria-label="Seções do plano">
          {(
            [
              { id: "subjects", label: `Edital & Assuntos (${subjects.length})` },
              { id: "cycle", label: "Ciclo & Agenda" },
              { id: "rules", label: "Regras, Pesos & Editais" },
            ] as const
          ).map((tab) => {
            const isSelected = planTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setPlanTab(tab.id)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-muted hover:bg-paper hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Modal / Drawer Forms for adding content — always rendered above tab panels */}
      {activeModal !== "none" && (
        <div id="plan-action-form" tabIndex={-1} className="glass-card rounded-2xl p-6 shadow-xl ring-1 ring-black/5 dark:ring-white/10 animate-fade-in">
          <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
            <h3 className="font-heading text-lg font-bold text-ink">
              {activeModal === "preparation"
                ? "Adicionar concurso"
                : activeModal === "subject"
                ? "Adicionar disciplina ou assunto"
                : "Agendar estudo"}
            </h3>
            <button
              type="button"
              onClick={() => setActiveModal("none")}
              className="text-xs text-muted hover:text-ink font-semibold"
            >
              ✕ Fechar
            </button>
          </div>

          {formError && (
            <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600">
              {formError}
            </p>
          )}

          {activeModal === "preparation" && (
            <form onSubmit={handlePreparationSubmit} className="grid gap-4 sm:grid-cols-2">
              <label className={`${fieldClass} sm:col-span-2`}>
                Nome do concurso
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Senado Federal - Analista de TI"
                  value={preparationName}
                  onChange={(e) => setPreparationName(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
              <details className="sm:col-span-2 rounded-xl border border-line bg-paper p-3">
                <summary className="cursor-pointer text-sm font-semibold text-ink">Detalhes opcionais do concurso</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className={fieldClass}>
                Órgão <span className="text-muted font-normal">(opcional)</span>
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Senado Federal"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
              <label className={fieldClass}>
                Cargo <span className="text-muted font-normal">(opcional)</span>
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Analista Legislativo"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
              <label className={fieldClass}>
                Banca <span className="text-muted font-normal">(opcional)</span>
                <input
                  className={inputClass}
                  type="text"
                  value={board}
                  onChange={(event) => setBoard(event.target.value)}
                  maxLength={120}
                  disabled={isSubmitting}
                  placeholder="Ex.: Cebraspe"
                />
              </label>
              <label className={fieldClass}>
                Data da Prova <span className="text-muted font-normal">(opcional)</span>
                <input
                  className={inputClass}
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
              <div className="flex items-center gap-2 sm:col-span-2 pt-2">
                <input
                  type="checkbox"
                  id="make-primary"
                  checked={makePrimary}
                  onChange={(e) => setMakePrimary(e.target.checked)}
                  className="accent-blue-600 size-4"
                />
                <label htmlFor="make-primary" className="text-xs font-semibold text-ink cursor-pointer">
                  Tornar esta a preparação principal do espaço
                </label>
              </div>
                </div>
              </details>

              <div className="flex justify-end gap-2 sm:col-span-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setActiveModal("none")}
                  className={buttonQuietClass}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className={buttonPrimaryClass} disabled={isSubmitting}>
                  {isSubmitting ? "Salvando..." : "Salvar Concurso"}
                </button>
              </div>
            </form>
          )}

          {activeModal === "subject" && (
            <form onSubmit={handleSubjectSubmit} className="grid gap-4 max-w-lg">
              <label className={fieldClass}>
                Nome da disciplina ou assunto
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Direito Constitucional"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>

              {orderedSubjects.length > 0 && (
                <details className="rounded-xl border border-line bg-paper p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-ink">Adicionar como assunto de uma disciplina (opcional)</summary>
                  <label className={`${fieldClass} mt-3`}>
                    Disciplina ou assunto principal
                    <select className={selectClass} value={subjectParentId} onChange={(event) => setSubjectParentId(event.target.value)} disabled={isSubmitting}>
                      <option value="">Nenhum · nova disciplina</option>
                      {orderedSubjects.map(({ subject, depth }) => (
                        <option key={subject.id} value={subject.id}>{"— ".repeat(depth)}{subject.name}</option>
                      ))}
                    </select>
                  </label>
                </details>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setActiveModal("none")}
                  className={buttonQuietClass}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className={buttonPrimaryClass} disabled={isSubmitting}>
                  {isSubmitting ? "Salvando..." : "Adicionar Disciplina"}
                </button>
              </div>
            </form>
          )}

          {activeModal === "task" && (
            <form onSubmit={handleTaskSubmit} className="grid gap-4 sm:grid-cols-2">
              <label className={`${fieldClass} sm:col-span-2`}>
                O que você vai estudar?
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Leitura e questões de Controle de Constitucionalidade"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>

              <label className={fieldClass}>
                Tempo de estudo (minutos)
                <input
                  className={inputClass}
                  type="number"
                  min="1"
                  max="1440"
                  value={taskMinutes}
                  onChange={(e) => setTaskMinutes(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>

              <p className="sm:col-span-2 text-xs text-muted">
                {!selectedPreparation
                  ? "Ao salvar, o app cria Meus estudos para organizar esta sessão. Ela aparecerá em Hoje."
                  : taskDate === dateKeyForTimezone(timezone)
                  ? "Ao salvar, este estudo aparece em Hoje. A data, o material e o roteiro podem ser ajustados se precisar."
                  : `Este estudo será agendado para ${taskDate.split("-").reverse().join("/")}. A data, o material e o roteiro podem ser ajustados se precisar.`}
              </p>

              <details className="sm:col-span-2 rounded-xl border border-line bg-paper p-3">
                <summary className="cursor-pointer text-sm font-semibold text-ink">Opções opcionais: disciplina, data, material e roteiro{hasTaskAdjustments ? " · ajustes preenchidos" : ""}</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className={fieldClass}>
                Disciplina
                <select
                  className={selectClass}
                  value={effectiveTaskSubjectId}
                  onChange={(e) => setTaskSubjectId(e.target.value)}
                  disabled={isSubmitting}
                >
                  {subjects.length !== 1 && <option value="">Nenhuma · deixar como Geral</option>}
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>{subj.name}</option>
                  ))}
                </select>
              </label>
              <label className={fieldClass}>
                Material da tarefa <span className="text-muted font-normal">(opcional)</span>
                <select className={selectClass} value={taskMaterialId} onChange={(event) => setTaskMaterialId(event.target.value)} disabled={isSubmitting || Boolean(materialsError)}>
                  <option value="">Sem material vinculado</option>
                  {materials.map((material) => (
                    <option key={material.id} value={material.id}>
                      {material.originalName}{material.sourceUrl ? " · link externo" : ""}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] font-normal text-muted">
                  {materialsError ? `Materiais indisponíveis: ${materialsError}` : "O material continua na Biblioteca e também fica associado a este estudo."}
                </span>
              </label>
              <button
                type="button"
                className={`${buttonSecondaryClass} justify-self-start`}
                onClick={() => void importMaterialHere("task")}
                disabled={Boolean(importingMaterialFor) || isSubmitting}
              >
                {importingMaterialFor === "task" ? "Importando arquivo..." : "Escolher arquivo para esta tarefa"}
              </button>

              <label className={fieldClass}>
                Data do Estudo
                <input
                  className={inputClass}
                  type="date"
                  value={taskDate}
                  onChange={(e) => setTaskDate(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>

              <label className={`${fieldClass} sm:col-span-2`}>
                Objetivo / Roteiro do Estudo <span className="text-muted font-normal">(opcional)</span>
                <textarea
                  className={textareaClass}
                  placeholder="Ex.: Ler artigos 101 a 103 da CF e responder 15 questões no app."
                  value={taskObjective}
                  onChange={(e) => setTaskObjective(e.target.value)}
                  disabled={isSubmitting}
                />
              </label>
                </div>
              </details>

              <div className="flex justify-end gap-2 sm:col-span-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setActiveModal("none")}
                  className={buttonQuietClass}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className={buttonPrimaryClass} disabled={isSubmitting}>
                  {isSubmitting ? "Agendando..." : "Agendar estudo"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 4. Tab panels: Ciclo & Agenda, Regras & Pesos, Edital & Assuntos */}
      {selectedPreparation && planTab === "cycle" && (
        <StudyCyclePanel
          preparationId={selectedPreparation.id}
          timezone={timezone}
          subjects={subjects}
          planning={studyPlanning}
          isLoading={isLoading}
          error={studyPlanningError}
          onChanged={(nextPlanning) => {
            setStudyPlanning(nextPlanning);
            onPlanChanged();
          }}
        />
      )}

      {selectedPreparation && planTab === "rules" && (
        <div className="grid gap-4">
            <SubjectReusePanel
              key={`reuse-${selectedPreparation.id}`}
              targetPreparationId={selectedPreparation.id}
              preparations={plan?.preparations ?? []}
              allSubjects={plan?.subjects ?? []}
              targetSubjects={subjects}
              onReused={(reusedMessage) => {
                setSubjectActionMessage(reusedMessage);
                onPlanChanged();
              }}
            />
            <NoticeComparisonPanel
              currentPreparation={selectedPreparation}
              preparations={plan?.preparations ?? []}
              allSubjects={plan?.subjects ?? []}
            />
        <section className="glass-card rounded-2xl p-5 shadow-xs" aria-labelledby="exam-config-title">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-600">Referência da prova</p>
              <h3 id="exam-config-title" className="mt-1 font-heading text-xl font-bold text-ink">
                Edital, regras e pesos
              </h3>
              <p className="mt-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                {selectedPreparation.referenceMaterialId
                  ? selectedPreparation.referenceDocumentStatus === "current"
                    ? "Edital vigente confirmado por você"
                    : "Pré-edital · documento anterior usado como referência"
                  : "Nenhum edital associado"}
              </p>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                O peso oficial é separado da prioridade de estudo usada no ciclo. As alterações ficam salvas na sua conta para esta preparação.
              </p>
            </div>
            <span className="rounded-full border border-line bg-paper px-3 py-1 text-[11px] font-semibold text-muted">
              {subjects.filter((subject) => subject.examWeight !== null).length} peso(s) informado(s)
            </span>
          </div>

          <form className="mt-4 grid gap-4" onSubmit={handleExamConfigSubmit}>
            {materialsError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
                Não foi possível carregar os materiais: {materialsError}
              </p>
            )}
            {examConfigError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
                {examConfigError}
              </p>
            )}
            {examConfigMessage && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300" role="status">
                {examConfigMessage}
              </p>
            )}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
              <label className={fieldClass}>
                Documento de referência
                <select
                  className={selectClass}
                  value={referenceMaterialId}
                  onChange={(event) => {
                    setReferenceMaterialId(event.target.value);
                    setReferenceDocumentStatus("reference");
                  }}
                  disabled={isSavingExamConfig}
                >
                  <option value="">Nenhum edital selecionado</option>
                  {selectedPreparation.referenceMaterialId &&
                    !materials.some((material) => material.id === selectedPreparation.referenceMaterialId) && (
                      <option value={selectedPreparation.referenceMaterialId}>
                        Documento salvo (não carregado)
                      </option>
                    )}
                  {materials.map((material) => (
                    <option key={material.id} value={material.id}>
                      {material.originalName}{material.sourceUrl ? " · link externo" : ""}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] font-normal text-muted">
                  O documento escolhido aparecerá também em Materiais. A vigência é confirmada por você.
                </span>
              </label>
              <button
                type="button"
                className={`${buttonSecondaryClass} justify-self-start`}
                onClick={() => void importMaterialHere("reference")}
                disabled={Boolean(importingMaterialFor) || isSavingExamConfig}
              >
                {importingMaterialFor === "reference" ? "Importando PDF..." : "Selecionar edital em PDF"}
              </button>

              <label className={fieldClass}>
                Situação do documento
                <select
                  className={selectClass}
                  value={referenceDocumentStatus}
                  onChange={(event) => setReferenceDocumentStatus(event.target.value as PreparationSummary["referenceDocumentStatus"])}
                  disabled={isSavingExamConfig || !referenceMaterialId}
                >
                  <option value="reference">Documento anterior · referência pré-edital</option>
                  <option value="current">Edital vigente · confirmado por mim</option>
                </select>
                <span className="text-[11px] font-normal text-muted">
                  Escolher um arquivo não confirma sua vigência. Classifique-o após conferir a publicação.
                </span>
              </label>

              <label className={fieldClass}>
                Regras da prova
                <textarea
                  className={`${textareaClass} min-h-28`}
                  value={examRulesMarkdown}
                  onChange={(event) => setExamRulesMarkdown(event.target.value)}
                  maxLength={20_000}
                  disabled={isSavingExamConfig}
                  placeholder="Ex.: cada questão vale 1 ponto; penalidade por erro; critérios de desempate..."
                />
                <span className="text-[11px] font-normal text-muted">Markdown opcional para preservar as observações da banca.</span>
              </label>
            </div>

            <div className="grid gap-3">
              <div>
                <h4 className="text-sm font-bold text-ink">Peso oficial por disciplina</h4>
                <p className="mt-1 text-[11px] text-muted">Deixe em branco quando o edital não informar peso para a disciplina.</p>
              </div>
              {subjects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
                  Cadastre disciplinas para informar os pesos da prova.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {subjects.map((subject) => (
                    <label key={subject.id} className={`${fieldClass} rounded-xl border border-line bg-paper/50 p-3`}>
                      <span className="truncate" title={subject.name}>{subject.name}</span>
                      <input
                        className={inputClass}
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={examWeights[subject.id] ?? ""}
                        onChange={(event) =>
                          setExamWeights((currentWeights) => ({
                            ...currentWeights,
                            [subject.id]: event.target.value,
                          }))
                        }
                        disabled={isSavingExamConfig}
                        placeholder="Sem peso"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-line pt-3">
              <button type="submit" className={buttonPrimaryClass} disabled={isSavingExamConfig}>
                {isSavingExamConfig ? "Salvando..." : "Salvar regras e pesos"}
              </button>
            </div>
          </form>
        </section>
        </div>
      )}

      {(!selectedPreparation || planTab === "subjects") && (
      <section className="grid gap-5" aria-labelledby="edital-grid-title">
        {selectedPreparation && (
          <NoticeStructureExtractor
            key={`extract-${selectedPreparation.id}`}
            preparationId={selectedPreparation.id}
            referenceMaterialId={selectedPreparation.referenceMaterialId}
            pdfMaterials={materials.filter((item) => item.mimeType === "application/pdf" && !item.sourceUrl)}
            existingSubjects={subjects}
            onApplied={(appliedMessage) => {
              setSubjectActionMessage(appliedMessage);
              onPlanChanged();
            }}
          />
        )}
        <div className="grid gap-2 border-b border-line pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Eyebrow>Seu conteúdo</Eyebrow>
              <h3 id="edital-grid-title" className="mt-1 font-heading text-xl font-bold text-ink">
                Disciplinas e assuntos
              </h3>
            </div>
            <span className="font-mono text-xs font-bold text-ink">
              {totalSubjects > 0 ? `${coveragePercent}% concluído · ${completedSubjects} de ${totalSubjects} tópicos` : "0 tópicos"}
            </span>
          </div>
          {totalSubjects > 0 && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={coveragePercent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${coveragePercent}%` }} />
            </div>
          )}
        </div>

        {currentPlan.preparations.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <h4 className="font-heading text-base font-bold text-ink">Nenhum concurso ou preparação cadastrado</h4>
            <p className="mt-1 text-sm text-muted">Use “Adicionar concurso” acima para criar seu concurso ou clique direto em “Agendar estudo”.</p>
          </div>
        ) : subjects.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <p className="text-sm text-muted">Nenhuma disciplina cadastrada ainda. Use “+ Nova Disciplina” acima ou extraia a estrutura do edital.</p>
          </div>
        ) : (
          <div className="grid gap-1.5">
            {orderedSubjects.map(({ subject: subj, depth }) => {
              const isExpanded = expandedSubjectId === subj.id;
              const parentName = subj.parentId
                ? subjects.find((item) => item.id === subj.parentId)?.name ?? null
                : null;
              const statusBadge =
                subj.studyStatus === "theory_completed"
                  ? { label: "Concluída", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" }
                  : subj.studyStatus === "in_progress"
                    ? { label: "Em andamento", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" }
                    : null;
              return (
                <div
                  key={subj.id}
                  className="rounded-xl border border-line bg-card px-3.5 py-2.5 shadow-xs transition-all hover:border-blue-500/40"
                  style={{ marginLeft: `${Math.min(depth, 3) * 14}px` }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <h4 className="truncate font-heading text-sm font-bold text-ink">{subj.name}</h4>
                      <span className="shrink-0 rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-muted">
                        {subj.parentId ? "Subassunto" : "Disciplina"}
                      </span>
                      {statusBadge && (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      )}
                      {parentName && (
                        <span className="truncate text-[11px] text-muted">· em {parentName}</span>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper p-0.5 text-[11px]" role="group" aria-label={`Progresso de ${subj.name}`}>
                        <button
                          type="button"
                          aria-pressed={subj.studyStatus === "theory_completed"}
                          disabled={updatingSubjectId !== null}
                          onClick={() =>
                            void handleSubjectStudyStatusChange(
                              subj.id,
                              subj.studyStatus === "theory_completed" ? "in_progress" : "theory_completed",
                            )
                          }
                          className={`rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer ${
                            subj.studyStatus === "theory_completed"
                              ? "bg-emerald-600 text-white"
                              : "text-muted hover:text-ink"
                          }`}
                          title="Marcar ou desmarcar Teoria concluída"
                        >
                          Teoria
                        </button>
                        <button
                          type="button"
                          aria-pressed={Boolean(optimisticChecklist[subj.id]?.reviewDone ?? subj.reviewDone)}
                          disabled={Boolean(updatingChecklistKeys[`${subj.id}:reviewDone`])}
                          onClick={() => void toggleSubjectFlag(subj, "reviewDone")}
                          className={`rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                            (optimisticChecklist[subj.id]?.reviewDone ?? subj.reviewDone)
                              ? "bg-blue-600 text-white"
                              : "text-muted hover:text-ink"
                          }`}
                          title="Marcar revisão feita"
                        >
                          Revisão
                        </button>
                        <button
                          type="button"
                          aria-pressed={Boolean(optimisticChecklist[subj.id]?.questionsDone ?? subj.questionsDone)}
                          disabled={Boolean(updatingChecklistKeys[`${subj.id}:questionsDone`])}
                          onClick={() => void toggleSubjectFlag(subj, "questionsDone")}
                          className={`rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                            (optimisticChecklist[subj.id]?.questionsDone ?? subj.questionsDone)
                              ? "bg-amber-600 text-white"
                              : "text-muted hover:text-ink"
                          }`}
                          title="Marcar bateria de questões feita"
                        >
                          Questões
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTaskSubjectId(subj.id);
                          setTaskTitle(`Estudo focado de ${subj.name}`);
                          setActiveModal("task");
                        }}
                        className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`}
                      >
                        Agendar
                      </button>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => {
                          if (isExpanded) {
                            setExpandedSubjectId(null);
                            if (editingSubjectId === subj.id) setEditingSubjectId(null);
                          } else {
                            setExpandedSubjectId(subj.id);
                          }
                        }}
                        className={`${buttonSecondaryClass} min-h-8 px-2.5 py-1 text-xs`}
                      >
                        {isExpanded ? "Fechar" : "Editar"}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-2.5 grid gap-3 border-t border-line pt-3">
                      <div className="grid gap-2 rounded-xl border border-dashed border-line bg-paper/70 p-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-center">
                        <label className={fieldClass}>
                          Estado do estudo
                          <select
                            className={selectClass}
                            value={subj.studyStatus}
                            onChange={(event) =>
                              void handleSubjectStudyStatusChange(
                                subj.id,
                                event.target.value as SubjectStudyStatus,
                              )
                            }
                            disabled={updatingSubjectId !== null}
                          >
                            <option value="not_started">Não iniciado</option>
                            <option value="in_progress">Em andamento</option>
                            <option value="theory_completed">Teoria concluída</option>
                          </select>
                        </label>
                        <p className="text-[11px] leading-relaxed text-muted">
                          {updatingSubjectId === subj.id
                            ? "Salvando estado..."
                            : "Marcar a teoria como concluída acompanha a cobertura do edital sem assumir domínio."}
                        </p>
                      </div>

                      {editingSubjectId === subj.id && (
                        <div className="grid gap-3 rounded-xl border border-blue-500/25 bg-paper/60 p-3 sm:grid-cols-2">
                          <label className={fieldClass}>
                            Nome do assunto
                            <input className={inputClass} value={editingSubjectName} onChange={(event) => setEditingSubjectName(event.target.value)} maxLength={160} disabled={pendingSubjectId !== null} />
                          </label>
                          <label className={fieldClass}>
                            Assunto pai
                            <select className={selectClass} value={editingParentId} onChange={(event) => setEditingParentId(event.target.value)} disabled={pendingSubjectId !== null}>
                              <option value="">Nenhum · disciplina principal</option>
                              {orderedSubjects
                                .filter(({ subject }) => subject.id !== subj.id && !isDescendantOf(subjects, subject, subj.id))
                                .map(({ subject, depth: parentDepth }) => (
                                  <option key={subject.id} value={subject.id}>{"— ".repeat(parentDepth)}{subject.name}</option>
                                ))}
                            </select>
                          </label>
                          <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
                            <button type="button" className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`} onClick={() => setEditingSubjectId(null)} disabled={pendingSubjectId !== null}>Cancelar</button>
                            <button type="button" className={`${buttonPrimaryClass} min-h-8 px-3 py-1 text-xs`} onClick={() => void handleUpdateSubject(subj)} disabled={pendingSubjectId !== null || !editingSubjectName.trim()}>
                              {pendingSubjectId === subj.id ? "Salvando..." : "Salvar assunto"}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`}
                          onClick={() => {
                            setEditingSubjectId(subj.id);
                            setEditingSubjectName(subj.name);
                            setEditingParentId(subj.parentId ?? "");
                            setSubjectActionError(null);
                          }}
                          disabled={pendingSubjectId !== null}
                        >
                          Renomear / mover
                        </button>
                        <button
                          type="button"
                          className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`}
                          aria-label={`Subir ${subj.name}`}
                          onClick={() => void handleMoveSubject(subj, "up")}
                          disabled={pendingSubjectId !== null || !hasSiblingInDirection(subjects, subj, "up")}
                        >
                          ↑ Subir
                        </button>
                        <button
                          type="button"
                          className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`}
                          aria-label={`Descer ${subj.name}`}
                          onClick={() => void handleMoveSubject(subj, "down")}
                          disabled={pendingSubjectId !== null || !hasSiblingInDirection(subjects, subj, "down")}
                        >
                          ↓ Descer
                        </button>
                        <button
                          type="button"
                          className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`}
                          onClick={() => {
                            setSubjectName("");
                            setSubjectParentId(subj.id);
                            setActiveModal("subject");
                          }}
                          disabled={pendingSubjectId !== null}
                        >
                          + Subassunto
                        </button>
                        <button
                          type="button"
                          className={`${buttonQuietClass} ml-auto min-h-8 px-2.5 py-1 text-xs text-danger hover:bg-danger-soft`}
                          onClick={() => void handleArchiveSubject(subj)}
                          disabled={pendingSubjectId !== null}
                        >
                          {subj.parentId ? "Excluir assunto" : "Excluir disciplina"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}
    </div>
  );
}

function orderSubjectsByHierarchy(subjects: SubjectSummary[]): Array<{ subject: SubjectSummary; depth: number }> {
  const byParent = new Map<string | null, SubjectSummary[]>();
  const ids = new Set(subjects.map((subject) => subject.id));
  for (const subject of subjects) {
    const parent = subject.parentId && ids.has(subject.parentId) ? subject.parentId : null;
    const siblings = byParent.get(parent) ?? [];
    siblings.push(subject);
    byParent.set(parent, siblings);
  }
  for (const siblings of byParent.values()) {
    siblings.sort((left, right) => left.position - right.position || left.name.localeCompare(right.name, "pt-BR") || left.id.localeCompare(right.id));
  }
  const visited = new Set<string>();
  const result: Array<{ subject: SubjectSummary; depth: number }> = [];
  const visit = (subject: SubjectSummary, depth: number) => {
    if (visited.has(subject.id)) return;
    visited.add(subject.id);
    result.push({ subject, depth });
    for (const child of byParent.get(subject.id) ?? []) visit(child, depth + 1);
  };
  for (const root of byParent.get(null) ?? []) visit(root, 0);
  for (const subject of subjects) visit(subject, 0);
  return result;
}

function isDescendantOf(subjects: SubjectSummary[], subject: SubjectSummary, ancestorId: string): boolean {
  let parentId = subject.parentId;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    if (parentId === ancestorId) return true;
    visited.add(parentId);
    parentId = subjects.find((item) => item.id === parentId)?.parentId ?? null;
  }
  return false;
}

function hasSiblingInDirection(
  subjects: SubjectSummary[],
  subject: SubjectSummary,
  direction: "up" | "down",
): boolean {
  const siblings = subjects
    .filter((item) => item.parentId === subject.parentId)
    .sort((left, right) => left.position - right.position || left.name.localeCompare(right.name, "pt-BR") || left.id.localeCompare(right.id));
  const index = siblings.findIndex((item) => item.id === subject.id);
  return direction === "up" ? index > 0 : index >= 0 && index < siblings.length - 1;
}

function parseLocalDate(dateKey: string | null): Date | null {
  if (!dateKey) return null;

  const date = new Date(`${dateKey}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatExamDate(dateKey: string | null): string {
  const date = parseLocalDate(dateKey);
  if (!date) return "Não definida";

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatExamCountdown(dateKey: string | null, timezone: string): string {
  const examDate = parseLocalDate(dateKey);
  if (!examDate) return "Informe uma data para acompanhar o prazo";

  const today = parseLocalDate(dateKeyForTimezone(timezone));
  if (!today) return "Não foi possível calcular o prazo";
  const daysUntilExam = Math.round((examDate.getTime() - today.getTime()) / 86_400_000);

  if (daysUntilExam < 0) return "A data informada já passou";
  if (daysUntilExam === 0) return "A prova é hoje";
  return `Faltam ${daysUntilExam} dias`;
}
