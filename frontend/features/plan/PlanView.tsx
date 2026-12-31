import { useEffect, useRef, useState, type FormEvent } from "react";
import { FiBookOpen, FiCalendar, FiChevronDown, FiChevronRight, FiFolder, FiPlus } from "react-icons/fi";
import { toast } from "sonner";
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
import { SubjectHubPanel } from "./SubjectHubPanel";
import { NoticeTemplatesPanel } from "./NoticeTemplatesPanel";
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
  section?: "subjects" | "cycle" | "rules";
  timezone: string;
  plan: StudyPlan | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onPlanChanged: () => void;
  onOpenToday: () => void;
  onOpenSubjectQuestions: (subjectId: string) => void;
  entryAction: "preparation" | "subject" | "task" | null;
  onEntryActionHandled: () => void;
  taskPreparationIdsToday: string[];
};

type ActiveModal = "none" | "preparation" | "subject" | "task";

export function PlanView({
  section = "subjects",
  timezone,
  plan,
  isLoading,
  error,
  onRetry,
  onPlanChanged,
  onOpenToday,
  onOpenSubjectQuestions,
  entryAction,
  onEntryActionHandled,
  taskPreparationIdsToday,
}: PlanViewProps) {
  const [selectedPreparationId, setSelectedPreparationId] = useState("");
  const [activeModal, setActiveModal] = useState<ActiveModal>("none");
  const [isPrepMenuOpen, setIsPrepMenuOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const prepMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPrepMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (prepMenuRef.current && !prepMenuRef.current.contains(event.target as Node)) {
        setIsPrepMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsPrepMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPrepMenuOpen]);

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
  const [quickSubjectName, setQuickSubjectName] = useState("");
  const [isQuickAddingSubject, setIsQuickAddingSubject] = useState(false);
  const [activeHubSubjectId, setActiveHubSubjectId] = useState<string | null>(null);
  const [expandedSubjectId, setExpandedSubjectId] = useState<string | null>(null);
  const [expandedTreeIds, setExpandedTreeIds] = useState<Record<string, boolean>>({});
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
  const setSubjectActionError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setSubjectActionMessage = (msg: string | null) => {
    if (!msg) return;
    if (msg.startsWith("Estudo adicionado a Hoje")) {
      toast.success(msg, { action: { label: "Ir para Hoje", onClick: onOpenToday } });
    } else {
      toast.success(msg);
    }
  };
  const [pendingSubjectId, setPendingSubjectId] = useState<string | null>(null);

  // Task form state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskObjective, setTaskObjective] = useState("");
  const [taskMinutes, setTaskMinutes] = useState("45");
  const [taskDate, setTaskDate] = useState(() => dateKeyForTimezone(timezone));
  const [taskSubjectId, setTaskSubjectId] = useState("");
  const [taskMaterialId, setTaskMaterialId] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const effectiveTab: "subjects" | "cycle" | "rules" = section;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const setSubjectStatusError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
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
  const setExamConfigError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setExamConfigMessage = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
  const [isSavingExamConfig, setIsSavingExamConfig] = useState(false);
  const setPrimaryError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setPrimaryMessage = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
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
  const disciplineCount = subjects.filter((item) => !item.parentId).length;
  const topicCount = subjects.length - disciplineCount;
  const subjectsById = new Map(subjects.map((item) => [item.id, item]));
  const childrenCountByParent = new Map<string, number>();
  for (const item of subjects) {
    if (item.parentId && subjectsById.has(item.parentId)) {
      childrenCountByParent.set(item.parentId, (childrenCountByParent.get(item.parentId) ?? 0) + 1);
    }
  }
  const parentIdsWithChildren = Array.from(childrenCountByParent.keys());
  const allTreeExpanded =
    parentIdsWithChildren.length > 0 &&
    parentIdsWithChildren.every((id) => Boolean(expandedTreeIds[id]));
  const toggleTreeNode = (subjectId: string) => {
    setExpandedTreeIds((current) => ({ ...current, [subjectId]: !current[subjectId] }));
  };
  const toggleAllTreeNodes = () => {
    if (allTreeExpanded) {
      setExpandedTreeIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const id of parentIdsWithChildren) next[id] = true;
      setExpandedTreeIds(next);
    }
  };
  const isSubjectVisibleInTree = (item: SubjectSummary): boolean => {
    let parentId = item.parentId;
    const visited = new Set<string>([item.id]);
    while (parentId) {
      if (visited.has(parentId)) return true;
      visited.add(parentId);
      const parent = subjectsById.get(parentId);
      if (!parent) return true;
      if (!expandedTreeIds[parent.id]) return false;
      parentId = parent.parentId;
    }
    return true;
  };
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

  const ensurePreparationId = async (): Promise<string> => {
    if (selectedPreparation) return selectedPreparation.id;
    const created = await createPreparation({
      name: "Meu Plano de Estudos",
      organization: null,
      role: null,
      board: null,
      examDate: null,
      makePrimary: true,
    });
    setSelectedPreparationId(created.id);
    return created.id;
  };

  const handleQuickAddDiscipline = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = quickSubjectName.trim();
    if (!trimmed || isQuickAddingSubject) return;
    setSubjectActionError(null);
    setSubjectActionMessage(null);
    setIsQuickAddingSubject(true);
    try {
      const prepId = await ensurePreparationId();
      const created = await createSubject({
        preparationId: prepId,
        name: trimmed,
        parentId: null,
      });
      setQuickSubjectName("");
      setSubjectActionMessage(`Disciplina "${created.name}" adicionada. Clique nela para gerenciar questões, materiais e notas.`);
      onPlanChanged();
    } catch (err: unknown) {
      setSubjectActionError(getDesktopErrorMessage(err));
    } finally {
      setIsQuickAddingSubject(false);
    }
  };

  const handleSubjectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim()) {
      setFormError("Informe o nome da disciplina.");
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const prepId = await ensurePreparationId();
      await createSubject({
        preparationId: prepId,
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

      {/* 1. Cabeçalho compacto do plano */}
      <section className="relative z-20 rounded-2xl border border-line bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {currentPlan.preparations.length > 1 ? (
                <select
                  aria-label="Selecionar concurso"
                  value={selectedPreparation?.id || ""}
                  onChange={(e) => {
                    setSelectedPreparationId(e.target.value);
                    setActiveHubSubjectId(null);
                  }}
                  className={`${selectClass} min-h-9 py-1.5 font-heading text-sm font-bold`}
                >
                  {currentPlan.preparations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.role ? ` · ${p.role}` : ""}{p.isPrimary ? " (principal)" : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <h2 className="font-heading text-xl font-extrabold tracking-tight text-ink">
                  {selectedPreparation
                    ? selectedPreparation.name
                    : section === "cycle"
                      ? "Ciclo de estudos"
                      : section === "rules"
                        ? "Edital e regras"
                        : "Disciplinas"}
                </h2>
              )}
              {selectedPreparation?.board && (
                <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  Banca: {selectedPreparation.board}
                </span>
              )}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>
                {disciplineCount} {disciplineCount === 1 ? "disciplina" : "disciplinas"} ·{" "}
                {topicCount} {topicCount === 1 ? "assunto" : "assuntos"}
              </span>
              {totalSubjects > 0 && <span>· {coveragePercent}% concluído</span>}
              {selectedPreparation?.examDate && (
                <span className="text-orange-600 dark:text-orange-400">· Prova: {examDateLabel} ({examCountdownLabel})</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTemplatesOpen((open) => !open)}
              className={`${buttonSecondaryClass} inline-flex items-center gap-1.5 text-xs`}
            >
              <FiBookOpen className="size-3.5" aria-hidden="true" />
              <span>{isTemplatesOpen ? "Fechar modelos" : "Modelos & JSON"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setActiveModal("task");
              }}
              className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
            >
              <FiCalendar className="size-3.5" aria-hidden="true" />
              <span>Agendar estudo</span>
            </button>
            <div ref={prepMenuRef} className="relative z-30">
              <button
                type="button"
                aria-expanded={isPrepMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsPrepMenuOpen((open) => !open)}
                className={`${buttonSecondaryClass} inline-flex items-center gap-1.5 text-xs cursor-pointer`}
              >
                <span>Concursos</span>
                <FiChevronDown className="size-3.5" aria-hidden="true" />
              </button>
              {isPrepMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-30 mt-2 grid min-w-56 gap-1 rounded-xl border border-line bg-card p-2 text-ink shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPrepMenuOpen(false);
                      setFormError(null);
                      setMakePrimary(!selectedPreparation);
                      setActiveModal("preparation");
                    }}
                    className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper cursor-pointer"
                  >
                    + Adicionar concurso
                  </button>
                  {selectedPreparation && !selectedPreparation.isPrimary && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsPrepMenuOpen(false);
                        void handleSetPrimary();
                      }}
                      disabled={isSettingPrimary}
                      className="rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-paper disabled:opacity-50 cursor-pointer"
                    >
                      {isSettingPrimary ? "Alternando..." : "Tornar este concurso principal"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {isTemplatesOpen && (
        <NoticeTemplatesPanel
          selectedPreparation={selectedPreparation}
          existingSubjects={subjects}
          onClose={() => setIsTemplatesOpen(false)}
          onApplied={(prepId, msg) => {
            setSelectedPreparationId(prepId);
            setIsTemplatesOpen(false);
            toast.success(msg);
            onPlanChanged();
          }}
        />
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
      {selectedPreparation && effectiveTab === "cycle" && (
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

      {selectedPreparation && effectiveTab === "rules" && (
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

          <form className="mt-4 grid gap-5" onSubmit={handleExamConfigSubmit}>
            {materialsError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
                Não foi possível carregar os materiais: {materialsError}
              </p>
            )}

            <div className="grid items-start gap-5 lg:grid-cols-2">
              <div className="grid gap-4">
                <label className={fieldClass}>
                  Documento de referência (da Biblioteca)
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
                        {material.originalName}{material.sourceUrl ? " · link" : ""}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={fieldClass}>
                  Situação do documento
                  <select
                    className={selectClass}
                    value={referenceDocumentStatus}
                    onChange={(event) => setReferenceDocumentStatus(event.target.value as PreparationSummary["referenceDocumentStatus"])}
                    disabled={isSavingExamConfig || !referenceMaterialId}
                  >
                    <option value="reference">Referência pré-edital</option>
                    <option value="current">Edital vigente</option>
                  </select>
                </label>
              </div>

              <label className={fieldClass}>
                Regras da prova
                <textarea
                  className={`${textareaClass} min-h-32`}
                  value={examRulesMarkdown}
                  onChange={(event) => setExamRulesMarkdown(event.target.value)}
                  maxLength={20_000}
                  disabled={isSavingExamConfig}
                  placeholder="Ex.: 1 ponto por acerto; 1 errada anula 1 certa; mínimo de 60% por bloco..."
                />
              </label>
            </div>

            <div className="grid gap-3 border-t border-line pt-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-ink">Peso oficial por disciplina</h4>
                <span className="text-[11px] text-muted">Opcional</span>
              </div>
              {subjects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                  Cadastre disciplinas na aba <strong>Disciplinas</strong> para definir os pesos da prova.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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
        </div>
      )}

      {(!selectedPreparation || effectiveTab === "subjects") && (
      <section className="grid gap-4" aria-labelledby="edital-grid-title">
        <div className="grid gap-2 border-b border-line pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Eyebrow>Seu conteúdo</Eyebrow>
              <h3 id="edital-grid-title" className="mt-1 font-heading text-xl font-bold text-ink">
                Disciplinas e assuntos
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {parentIdsWithChildren.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllTreeNodes}
                  className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1 px-2.5 py-1 text-xs`}
                >
                  {allTreeExpanded ? (
                    <>
                      <FiChevronDown className="size-3.5" aria-hidden="true" />
                      <span>Recolher assuntos</span>
                    </>
                  ) : (
                    <>
                      <FiChevronRight className="size-3.5" aria-hidden="true" />
                      <span>Expandir assuntos</span>
                    </>
                  )}
                </button>
              )}
              <span className="font-mono text-xs font-bold text-ink">
                {totalSubjects > 0 ? `${coveragePercent}% concluído · ${completedSubjects} de ${totalSubjects} tópicos` : "0 tópicos"}
              </span>
            </div>
          </div>
          {totalSubjects > 0 && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={coveragePercent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${coveragePercent}%` }} />
            </div>
          )}
        </div>

        {activeHubSubjectId && selectedPreparation && subjects.some((item) => item.id === activeHubSubjectId) ? (
          <SubjectHubPanel
            subject={subjects.find((item) => item.id === activeHubSubjectId)!}
            preparationId={selectedPreparation.id}
            allSubjects={subjects}
            timezone={timezone}
            onBack={() => setActiveHubSubjectId(null)}
            onPlanChanged={onPlanChanged}
            onScheduleStudy={(targetSubject) => {
              setActiveHubSubjectId(null);
              setTaskSubjectId(targetSubject.id);
              setTaskTitle(`Estudo focado de ${targetSubject.name}`);
              setActiveModal("task");
            }}
            onOpenSubjectQuestions={onOpenSubjectQuestions}
          />
        ) : (
        <>
        <form onSubmit={handleQuickAddDiscipline} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-3.5 shadow-xs">
          <input
            type="text"
            className={`${inputClass} min-w-56 flex-1`}
            placeholder="Adicionar disciplina rapidamente (ex.: Língua Portuguesa, Direito Constitucional...)"
            value={quickSubjectName}
            onChange={(event) => setQuickSubjectName(event.target.value)}
            disabled={isQuickAddingSubject}
          />
          <button
            type="submit"
            className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
            disabled={isQuickAddingSubject || !quickSubjectName.trim()}
          >
            <FiPlus className="size-3.5" aria-hidden="true" />
            <span>{isQuickAddingSubject ? "Adicionando..." : "Adicionar disciplina"}</span>
          </button>
        </form>

        {subjects.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <h4 className="font-heading text-base font-bold text-ink">Nenhuma disciplina cadastrada ainda</h4>
            <p className="mt-1 text-sm text-muted">Digite o nome da disciplina acima (ex.: Português) para criar e abrir a aba completa dela com questões, materiais e notas.</p>
          </div>
        ) : (
          <div className="grid gap-1.5">
            {orderedSubjects.map(({ subject: subj, depth }) => {
              if (!isSubjectVisibleInTree(subj)) return null;
              const isExpanded = expandedSubjectId === subj.id;
              const childCount = childrenCountByParent.get(subj.id) ?? 0;
              const isChildrenExpanded = Boolean(expandedTreeIds[subj.id]);
              const parentName = subj.parentId
                ? subjectsById.get(subj.parentId)?.name ?? null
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
                      {childCount > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleTreeNode(subj.id)}
                          aria-expanded={isChildrenExpanded}
                          aria-label={`${isChildrenExpanded ? "Recolher" : "Expandir"} ${childCount} assunto(s) de ${subj.name}`}
                          className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-muted transition-colors hover:border-blue-500/50 hover:text-ink cursor-pointer"
                          title={isChildrenExpanded ? "Recolher assuntos" : "Expandir assuntos"}
                        >
                          {isChildrenExpanded ? (
                            <FiChevronDown className="size-3.5" aria-hidden="true" />
                          ) : (
                            <FiChevronRight className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveHubSubjectId(subj.id)}
                        className="truncate text-left font-heading text-sm font-bold text-ink hover:text-blue-500 transition-colors cursor-pointer"
                        title={`Abrir aba de ${subj.name} (questões, materiais e notas)`}
                      >
                        {subj.name}
                      </button>
                      <span className="shrink-0 rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold text-muted">
                        {subj.parentId ? "Subassunto" : "Disciplina"}
                      </span>
                      {childCount > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleTreeNode(subj.id)}
                          className="shrink-0 rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 transition-colors hover:bg-blue-500/20 dark:text-blue-400 cursor-pointer"
                        >
                          {childCount} {childCount === 1 ? "assunto" : "assuntos"}
                        </button>
                      )}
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
                      <button
                        type="button"
                        onClick={() => setActiveHubSubjectId(subj.id)}
                        className={`${buttonSecondaryClass} inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs`}
                        title={`Ver questões, materiais e notas de ${subj.name}`}
                      >
                        <FiFolder className="size-3.5" aria-hidden="true" />
                        <span>Abrir</span>
                      </button>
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
        </>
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
