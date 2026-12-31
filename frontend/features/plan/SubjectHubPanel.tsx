import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  FiArrowLeft,
  FiBookOpen,
  FiCalendar,
  FiExternalLink,
  FiFileText,
  FiHelpCircle,
  FiLayers,
  FiList,
  FiPlay,
  FiPlus,
  FiTrash2,
} from "react-icons/fi";
import {
  createFlashcard,
  createQuestion,
  createSubject,
  deleteFlashcard,
  deleteMaterial,
  deleteNote,
  getDesktopErrorMessage,
  getFlashcards,
  getMaterials,
  getNotes,
  getQuestions,
  registerMaterialLink,
  saveNote,
  setSubjectStudyStatus,
  updateSubjectChecklist,
} from "../../shared/api";
import { dateKeyForTimezone } from "../../shared/date";
import type {
  FlashcardSummary,
  MaterialSummary,
  NoteSummary,
  QuestionSummary,
  SubjectStudyStatus,
  SubjectSummary,
} from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  fieldClass,
  inputClass,
  selectClass,
  textareaClass,
} from "../../shared/ui/primitives";

type SubjectHubTab = "topics" | "questions" | "materials" | "notes_cards";

type SubjectHubPanelProps = {
  subject: SubjectSummary;
  preparationId: string;
  allSubjects: SubjectSummary[];
  timezone: string;
  onBack: () => void;
  onPlanChanged: () => void;
  onScheduleStudy: (subject: SubjectSummary) => void;
  onOpenSubjectQuestions: (subjectId: string) => void;
};

export function SubjectHubPanel({
  subject,
  preparationId,
  allSubjects,
  timezone,
  onBack,
  onPlanChanged,
  onScheduleStudy,
  onOpenSubjectQuestions,
}: SubjectHubPanelProps) {
  const [activeTab, setActiveTab] = useState<SubjectHubTab>("topics");
  const [questions, setQuestions] = useState<QuestionSummary[]>([]);
  const [materials, setMaterials] = useState<MaterialSummary[]>([]);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const setFeedback = (msg: string | null) => {
    if (msg) toast.success(msg);
  };
  const setActionError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };

  // Quick topic creation
  const [newTopicName, setNewTopicName] = useState("");
  const [isAddingTopic, setIsAddingTopic] = useState(false);

  // Quick question creation
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [qType, setQType] = useState<"multiple_choice" | "true_false">("multiple_choice");
  const [qStatement, setQStatement] = useState("");
  const [qOptA, setQOptA] = useState("");
  const [qOptB, setQOptB] = useState("");
  const [qOptC, setQOptC] = useState("");
  const [qOptD, setQOptD] = useState("");
  const [qOptE, setQOptE] = useState("");
  const [qAnswerKey, setQAnswerKey] = useState("A");
  const [qBoard, setQBoard] = useState("");
  const [qExplanation, setQExplanation] = useState("");
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);

  // Quick material link creation
  const [showMaterialForm, setShowMaterialForm] = useState(false);
  const [matTitle, setMatTitle] = useState("");
  const [matUrl, setMatUrl] = useState("");
  const [isSavingMaterial, setIsSavingMaterial] = useState(false);

  // Quick note creation
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Quick flashcard creation
  const [showCardForm, setShowCardForm] = useState(false);
  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [isSavingCard, setIsSavingCard] = useState(false);

  // Inline checklist busy lock
  const [busyTopicKey, setBusyTopicKey] = useState<string | null>(null);

  const today = dateKeyForTimezone(timezone);
  const childTopics = allSubjects.filter((item) => item.parentId === subject.id);
  const subjectFamilyIds = new Set([subject.id, ...childTopics.map((item) => item.id)]);

  const loadHubData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadedQuestions, allMaterials, allNotes, allCards] = await Promise.all([
        getQuestions({
          subjectId: subject.id,
          questionType: null,
          status: null,
          board: null,
          examYear: null,
          attemptStatus: null,
          notebookId: null,
          searchText: null,
          limit: 100,
          offset: 0,
        }),
        getMaterials(),
        getNotes(),
        getFlashcards(today, 0),
      ]);
      setQuestions(loadedQuestions);
      setMaterials(
        allMaterials.filter((item) =>
          item.subjects.some((linked) => subjectFamilyIds.has(linked.id)),
        ),
      );
      setNotes(allNotes.filter((item) => item.subjectId !== null && subjectFamilyIds.has(item.subjectId)));
      setFlashcards(allCards.filter((item) => item.subjectId !== null && subjectFamilyIds.has(item.subjectId)));
    } catch (error: unknown) {
      setLoadError(getDesktopErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [subject.id, today, allSubjects.length]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  const handleAddTopic = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newTopicName.trim();
    if (!trimmed || isAddingTopic) return;
    setActionError(null);
    setFeedback(null);
    setIsAddingTopic(true);
    try {
      await createSubject({
        preparationId,
        name: trimmed,
        parentId: subject.id,
      });
      setNewTopicName("");
      setFeedback(`Assunto "${trimmed}" adicionado em ${subject.name}.`);
      onPlanChanged();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setIsAddingTopic(false);
    }
  };

  const handleToggleTheory = async (target: SubjectSummary) => {
    const key = `${target.id}:theory`;
    if (busyTopicKey) return;
    setBusyTopicKey(key);
    setActionError(null);
    try {
      const nextStatus: SubjectStudyStatus =
        target.studyStatus === "theory_completed" ? "in_progress" : "theory_completed";
      await setSubjectStudyStatus({ subjectId: target.id, status: nextStatus });
      onPlanChanged();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setBusyTopicKey(null);
    }
  };

  const handleToggleChecklist = async (target: SubjectSummary, field: "reviewDone" | "questionsDone") => {
    const key = `${target.id}:${field}`;
    if (busyTopicKey) return;
    setBusyTopicKey(key);
    setActionError(null);
    try {
      await updateSubjectChecklist({
        subjectId: target.id,
        [field]: !target[field],
      });
      onPlanChanged();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setBusyTopicKey(null);
    }
  };

  const handleCreateQuestion = async (event: FormEvent) => {
    event.preventDefault();
    const statement = qStatement.trim();
    if (!statement) {
      setActionError("Informe o enunciado da questão.");
      return;
    }

    const options =
      qType === "true_false"
        ? [
            { key: "true", text: "Certo" },
            { key: "false", text: "Errado" },
          ]
        : [
            { key: "A", text: qOptA.trim() },
            { key: "B", text: qOptB.trim() },
            { key: "C", text: qOptC.trim() },
            { key: "D", text: qOptD.trim() },
            { key: "E", text: qOptE.trim() },
          ].filter((item) => item.text.length > 0);

    if (options.length < 2) {
      setActionError("Preencha pelo menos duas alternativas.");
      return;
    }

    const validAnswerKey = options.some((item) => item.key === qAnswerKey)
      ? qAnswerKey
      : options[0].key;

    setActionError(null);
    setFeedback(null);
    setIsSavingQuestion(true);
    try {
      await createQuestion({
        statementMarkdown: statement,
        questionType: qType,
        options,
        answerKey: validAnswerKey,
        explanationMarkdown: qExplanation.trim() || null,
        subjectId: subject.id,
        board: qBoard.trim() || null,
        examYear: null,
        sourceName: null,
        organization: null,
        role: null,
      });
      setQStatement("");
      setQOptA("");
      setQOptB("");
      setQOptC("");
      setQOptD("");
      setQOptE("");
      setQExplanation("");
      setQBoard("");
      setShowQuestionForm(false);
      setFeedback(`Questão salva em ${subject.name}.`);
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleAddMaterialLink = async (event: FormEvent) => {
    event.preventDefault();
    const url = matUrl.trim();
    if (!url) {
      setActionError("Informe o link do material.");
      return;
    }
    setActionError(null);
    setFeedback(null);
    setIsSavingMaterial(true);
    try {
      await registerMaterialLink({
        url,
        title: matTitle.trim() || null,
        subjectId: subject.id,
      });
      setMatTitle("");
      setMatUrl("");
      setShowMaterialForm(false);
      setFeedback(`Material vinculado a ${subject.name}.`);
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setIsSavingMaterial(false);
    }
  };

  const handleDeleteMaterial = async (item: MaterialSummary) => {
    if (!window.confirm(`Remover o material "${item.originalName}"?`)) return;
    setActionError(null);
    try {
      await deleteMaterial(item.id);
      setFeedback("Material removido.");
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    }
  };

  const handleAddNote = async (event: FormEvent) => {
    event.preventDefault();
    const title = noteTitle.trim();
    const contentMarkdown = noteContent.trim();
    if (!title || !contentMarkdown) {
      setActionError("Preencha título e conteúdo da anotação.");
      return;
    }
    setActionError(null);
    setFeedback(null);
    setIsSavingNote(true);
    try {
      await saveNote({
        id: null,
        materialId: null,
        title,
        contentMarkdown,
        subjectId: subject.id,
      });
      setNoteTitle("");
      setNoteContent("");
      setShowNoteForm(false);
      setFeedback(`Anotação salva em ${subject.name}.`);
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNote = async (note: NoteSummary) => {
    if (!window.confirm(`Excluir a anotação "${note.title}"?`)) return;
    setActionError(null);
    try {
      await deleteNote(note.id);
      setFeedback("Anotação excluída.");
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    }
  };

  const handleAddFlashcard = async (event: FormEvent) => {
    event.preventDefault();
    const front = cardFront.trim();
    const back = cardBack.trim();
    if (!front || !back) {
      setActionError("Preencha frente e verso do flashcard.");
      return;
    }
    setActionError(null);
    setFeedback(null);
    setIsSavingCard(true);
    try {
      await createFlashcard({
        front,
        back,
        subjectId: subject.id,
        today,
      });
      setCardFront("");
      setCardBack("");
      setShowCardForm(false);
      setFeedback(`Flashcard criado em ${subject.name}.`);
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    } finally {
      setIsSavingCard(false);
    }
  };

  const handleDeleteFlashcard = async (card: FlashcardSummary) => {
    if (!window.confirm("Excluir este flashcard?")) return;
    setActionError(null);
    try {
      await deleteFlashcard(card.id);
      setFeedback("Flashcard excluído.");
      await loadHubData();
    } catch (error: unknown) {
      setActionError(getDesktopErrorMessage(error));
    }
  };

  const tabs: Array<{ id: SubjectHubTab; label: string; count: number; icon: typeof FiList }> = [
    { id: "topics", label: "Assuntos", count: childTopics.length, icon: FiList },
    { id: "questions", label: "Questões", count: questions.length, icon: FiHelpCircle },
    { id: "materials", label: "Materiais", count: materials.length, icon: FiBookOpen },
    { id: "notes_cards", label: "Notas & Cartões", count: notes.length + flashcards.length, icon: FiLayers },
  ];

  return (
    <div className="grid gap-5">
      {/* Header do Hub da Disciplina */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="mb-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 -ml-2 text-xs font-semibold text-muted hover:bg-paper hover:text-ink transition-colors cursor-pointer"
            >
              <FiArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Voltar para disciplinas</span>
            </button>
            <Eyebrow>Hub da disciplina</Eyebrow>
            <h2 className="mt-1 font-heading text-2xl font-extrabold text-ink">{subject.name}</h2>
            <p className="mt-1 text-xs text-muted">
              Tudo desta disciplina centralizado: assuntos, questões, materiais, anotações e flashcards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onScheduleStudy(subject)}
              className={`${buttonSecondaryClass} inline-flex items-center gap-1.5 text-xs`}
            >
              <FiCalendar className="size-3.5" aria-hidden="true" />
              <span>Agendar estudo</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSubjectQuestions(subject.id)}
              className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
            >
              <FiPlay className="size-3.5" aria-hidden="true" />
              <span>Praticar questões</span>
            </button>
          </div>
        </div>

        {/* Progresso rápido da disciplina + Abas */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <nav className="flex flex-wrap items-center gap-1.5" aria-label={`Abas de ${subject.name}`}>
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setActionError(null);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-paper text-muted hover:text-ink"
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      isActive ? "bg-white/20 text-white" : "bg-card text-muted"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper p-1 text-[11px]">
            <button
              type="button"
              onClick={() => void handleToggleTheory(subject)}
              disabled={busyTopicKey !== null}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                subject.studyStatus === "theory_completed"
                  ? "bg-emerald-600 text-white"
                  : "text-muted hover:text-ink"
              }`}
            >
              Teoria
            </button>
            <button
              type="button"
              onClick={() => void handleToggleChecklist(subject, "reviewDone")}
              disabled={busyTopicKey !== null}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                subject.reviewDone ? "bg-blue-600 text-white" : "text-muted hover:text-ink"
              }`}
            >
              Revisão
            </button>
            <button
              type="button"
              onClick={() => void handleToggleChecklist(subject, "questionsDone")}
              disabled={busyTopicKey !== null}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                subject.questionsDone ? "bg-amber-600 text-white" : "text-muted hover:text-ink"
              }`}
            >
              Questões
            </button>
          </div>
        </div>
      </section>

      {loadError && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-600" role="alert">
          {loadError}
        </p>
      )}

      {/* ABA 1: ASSUNTOS / TÓPICOS */}
      {activeTab === "topics" && (
        <section className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-xs">
          <form onSubmit={handleAddTopic} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              className={`${inputClass} min-w-56 flex-1`}
              placeholder={`Adicionar assunto em ${subject.name} (ex.: Crase, Concordância, Interpretação...)`}
              value={newTopicName}
              onChange={(event) => setNewTopicName(event.target.value)}
              disabled={isAddingTopic}
            />
            <button
              type="submit"
              className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
              disabled={isAddingTopic || !newTopicName.trim()}
            >
              <FiPlus className="size-3.5" aria-hidden="true" />
              <span>{isAddingTopic ? "Adicionando..." : "Adicionar assunto"}</span>
            </button>
          </form>

          {childTopics.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
              Nenhum subassunto cadastrado ainda. Use o campo acima para dividir {subject.name} em tópicos do edital.
            </p>
          ) : (
            <div className="grid gap-2">
              {childTopics.map((topic) => (
                <div
                  key={topic.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-3.5 py-2.5"
                >
                  <span className="text-sm font-semibold text-ink">{topic.name}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleTheory(topic)}
                      disabled={busyTopicKey !== null}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        topic.studyStatus === "theory_completed"
                          ? "bg-emerald-600 text-white"
                          : "border border-line bg-card text-muted hover:text-ink"
                      }`}
                    >
                      Teoria
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleChecklist(topic, "reviewDone")}
                      disabled={busyTopicKey !== null}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        topic.reviewDone
                          ? "bg-blue-600 text-white"
                          : "border border-line bg-card text-muted hover:text-ink"
                      }`}
                    >
                      Revisão
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleChecklist(topic, "questionsDone")}
                      disabled={busyTopicKey !== null}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        topic.questionsDone
                          ? "bg-amber-600 text-white"
                          : "border border-line bg-card text-muted hover:text-ink"
                      }`}
                    >
                      Questões
                    </button>
                    <button
                      type="button"
                      onClick={() => onScheduleStudy(topic)}
                      className={`${buttonSecondaryClass} min-h-7 px-2.5 py-1 text-[11px]`}
                    >
                      Agendar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA 2: QUESTÕES */}
      {activeTab === "questions" && (
        <section className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-bold text-ink">
                Questões de {subject.name}
              </h3>
              <p className="text-xs text-muted">
                Cadastre questões aqui ou abra o modo de prática focado nesta disciplina.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowQuestionForm((open) => !open)}
                className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
              >
                <FiPlus className="size-3.5" aria-hidden="true" />
                <span>{showQuestionForm ? "Fechar formulário" : "Nova questão"}</span>
              </button>
              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenSubjectQuestions(subject.id)}
                  className={`${buttonSecondaryClass} inline-flex items-center gap-1.5 text-xs`}
                >
                  <FiPlay className="size-3.5" aria-hidden="true" />
                  <span>Resolver bateria</span>
                </button>
              )}
            </div>
          </div>

          {showQuestionForm && (
            <form onSubmit={handleCreateQuestion} className="grid gap-3 rounded-xl border border-blue-500/30 bg-paper p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={fieldClass}>
                  Formato
                  <select
                    className={selectClass}
                    value={qType}
                    onChange={(event) => {
                      const next = event.target.value as "multiple_choice" | "true_false";
                      setQType(next);
                      setQAnswerKey(next === "true_false" ? "true" : "A");
                    }}
                  >
                    <option value="multiple_choice">Múltipla escolha</option>
                    <option value="true_false">Certo / Errado</option>
                  </select>
                </label>
                <label className={fieldClass}>
                  Gabarito
                  <select
                    className={selectClass}
                    value={qAnswerKey}
                    onChange={(event) => setQAnswerKey(event.target.value)}
                  >
                    {qType === "true_false" ? (
                      <>
                        <option value="true">Certo</option>
                        <option value="false">Errado</option>
                      </>
                    ) : (
                      <>
                        <option value="A">A</option>
                        <option value="B">B</option>
                        <option value="C">C</option>
                        <option value="D">D</option>
                        <option value="E">E</option>
                      </>
                    )}
                  </select>
                </label>
                <label className={fieldClass}>
                  Banca (opcional)
                  <input
                    className={inputClass}
                    type="text"
                    placeholder="Ex.: Cebraspe, FGV"
                    value={qBoard}
                    onChange={(event) => setQBoard(event.target.value)}
                  />
                </label>
              </div>

              <label className={fieldClass}>
                Enunciado
                <textarea
                  className={`${textareaClass} min-h-24`}
                  placeholder="Digite ou cole o enunciado da questão..."
                  value={qStatement}
                  onChange={(event) => setQStatement(event.target.value)}
                />
              </label>

              {qType === "multiple_choice" && (
                <div className="grid gap-2">
                  <input className={inputClass} placeholder="Alternativa A" value={qOptA} onChange={(e) => setQOptA(e.target.value)} />
                  <input className={inputClass} placeholder="Alternativa B" value={qOptB} onChange={(e) => setQOptB(e.target.value)} />
                  <input className={inputClass} placeholder="Alternativa C" value={qOptC} onChange={(e) => setQOptC(e.target.value)} />
                  <input className={inputClass} placeholder="Alternativa D" value={qOptD} onChange={(e) => setQOptD(e.target.value)} />
                  <input className={inputClass} placeholder="Alternativa E (opcional)" value={qOptE} onChange={(e) => setQOptE(e.target.value)} />
                </div>
              )}

              <label className={fieldClass}>
                Comentário / resolução (opcional)
                <textarea
                  className={`${textareaClass} min-h-16`}
                  placeholder="Por que o gabarito está certo?"
                  value={qExplanation}
                  onChange={(event) => setQExplanation(event.target.value)}
                />
              </label>

              <div className="flex justify-end gap-2">
                <button type="button" className={buttonQuietClass} onClick={() => setShowQuestionForm(false)}>
                  Cancelar
                </button>
                <button type="submit" className={buttonPrimaryClass} disabled={isSavingQuestion}>
                  {isSavingQuestion ? "Salvando..." : "Salvar questão"}
                </button>
              </div>
            </form>
          )}

          {isLoading ? (
            <p className="py-6 text-center text-xs text-muted">Carregando questões...</p>
          ) : questions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
              Nenhuma questão cadastrada em {subject.name}. Clique em "Nova questão" acima para adicionar.
            </p>
          ) : (
            <div className="grid gap-2">
              {questions.map((q) => (
                <div key={q.id} className="rounded-xl border border-line bg-paper/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-card px-2 py-0.5 font-semibold text-ink border border-line">
                        {q.questionType === "true_false" ? "Certo / Errado" : "Múltipla escolha"}
                      </span>
                      {q.board && <span>{q.board}</span>}
                      {q.examYear && <span>· {q.examYear}</span>}
                    </div>
                    {q.answerKey && (
                      <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Gabarito: {q.answerKey === "true" ? "Certo" : q.answerKey === "false" ? "Errado" : q.answerKey}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-ink">{q.statementMarkdown}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA 3: MATERIAIS */}
      {activeTab === "materials" && (
        <section className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-bold text-ink">Materiais de {subject.name}</h3>
              <p className="text-xs text-muted">Links de aulas, PDFs online, lei seca e apostilas desta disciplina.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowMaterialForm((open) => !open)}
              className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
            >
              <FiPlus className="size-3.5" aria-hidden="true" />
              <span>{showMaterialForm ? "Fechar" : "Adicionar material / link"}</span>
            </button>
          </div>

          {showMaterialForm && (
            <form onSubmit={handleAddMaterialLink} className="grid gap-3 rounded-xl border border-blue-500/30 bg-paper p-4 sm:grid-cols-2">
              <label className={fieldClass}>
                Título do material
                <input
                  className={inputClass}
                  type="text"
                  placeholder="Ex.: Apostila de Sintaxe / Aula 03"
                  value={matTitle}
                  onChange={(event) => setMatTitle(event.target.value)}
                />
              </label>
              <label className={fieldClass}>
                Link (URL)
                <input
                  className={inputClass}
                  type="url"
                  required
                  placeholder="https://..."
                  value={matUrl}
                  onChange={(event) => setMatUrl(event.target.value)}
                />
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" className={buttonQuietClass} onClick={() => setShowMaterialForm(false)}>
                  Cancelar
                </button>
                <button type="submit" className={buttonPrimaryClass} disabled={isSavingMaterial}>
                  {isSavingMaterial ? "Salvando..." : "Salvar material"}
                </button>
              </div>
            </form>
          )}

          {isLoading ? (
            <p className="py-6 text-center text-xs text-muted">Carregando materiais...</p>
          ) : materials.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
              Nenhum material vinculado a {subject.name} ainda.
            </p>
          ) : (
            <div className="grid gap-2">
              {materials.map((mat) => (
                <div key={mat.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{mat.originalName}</p>
                    {mat.sourceUrl && (
                      <p className="truncate text-[11px] text-muted">{mat.sourceUrl}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {mat.sourceUrl && (
                      <a
                        href={mat.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${buttonSecondaryClass} inline-flex min-h-8 items-center gap-1 px-2.5 py-1 text-xs`}
                      >
                        <FiExternalLink className="size-3.5" aria-hidden="true" />
                        <span>Abrir</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteMaterial(mat)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-muted hover:border-red-500/40 hover:text-red-500 cursor-pointer"
                      aria-label={`Remover ${mat.originalName}`}
                    >
                      <FiTrash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA 4: NOTAS & FLASHCARDS */}
      {activeTab === "notes_cards" && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Notas */}
          <section className="grid gap-4 content-start rounded-2xl border border-line bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FiFileText className="size-4 text-blue-500" aria-hidden="true" />
                <h3 className="font-heading text-base font-bold text-ink">Anotações ({notes.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNoteForm((open) => !open)}
                className={`${buttonPrimaryClass} inline-flex min-h-8 items-center gap-1 px-3 py-1 text-xs`}
              >
                <FiPlus className="size-3.5" aria-hidden="true" />
                <span>Nova nota</span>
              </button>
            </div>

            {showNoteForm && (
              <form onSubmit={handleAddNote} className="grid gap-3 rounded-xl border border-blue-500/30 bg-paper p-3.5">
                <input
                  className={inputClass}
                  placeholder="Título do resumo / nota"
                  value={noteTitle}
                  onChange={(event) => setNoteTitle(event.target.value)}
                />
                <textarea
                  className={`${textareaClass} min-h-24`}
                  placeholder="Escreva suas anotações de estudo..."
                  value={noteContent}
                  onChange={(event) => setNoteContent(event.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className={buttonQuietClass} onClick={() => setShowNoteForm(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className={buttonPrimaryClass} disabled={isSavingNote}>
                    {isSavingNote ? "Salvando..." : "Salvar nota"}
                  </button>
                </div>
              </form>
            )}

            {notes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                Nenhuma anotação em {subject.name}.
              </p>
            ) : (
              <div className="grid gap-2">
                {notes.map((note) => (
                  <div key={note.id} className="rounded-xl border border-line bg-paper/60 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-ink">{note.title}</h4>
                      <button
                        type="button"
                        onClick={() => void handleDeleteNote(note)}
                        className="text-muted hover:text-red-500 cursor-pointer"
                        aria-label={`Excluir nota ${note.title}`}
                      >
                        <FiTrash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-muted line-clamp-4">{note.contentMarkdown}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Flashcards */}
          <section className="grid gap-4 content-start rounded-2xl border border-line bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FiLayers className="size-4 text-amber-500" aria-hidden="true" />
                <h3 className="font-heading text-base font-bold text-ink">Flashcards ({flashcards.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCardForm((open) => !open)}
                className={`${buttonPrimaryClass} inline-flex min-h-8 items-center gap-1 px-3 py-1 text-xs`}
              >
                <FiPlus className="size-3.5" aria-hidden="true" />
                <span>Novo cartão</span>
              </button>
            </div>

            {showCardForm && (
              <form onSubmit={handleAddFlashcard} className="grid gap-3 rounded-xl border border-blue-500/30 bg-paper p-3.5">
                <textarea
                  className={`${textareaClass} min-h-16`}
                  placeholder="Frente (pergunta / conceito)"
                  value={cardFront}
                  onChange={(event) => setCardFront(event.target.value)}
                />
                <textarea
                  className={`${textareaClass} min-h-16`}
                  placeholder="Verso (resposta)"
                  value={cardBack}
                  onChange={(event) => setCardBack(event.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className={buttonQuietClass} onClick={() => setShowCardForm(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className={buttonPrimaryClass} disabled={isSavingCard}>
                    {isSavingCard ? "Salvando..." : "Salvar cartão"}
                  </button>
                </div>
              </form>
            )}

            {flashcards.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                Nenhum flashcard em {subject.name}.
              </p>
            ) : (
              <div className="grid gap-2">
                {flashcards.map((card) => (
                  <div key={card.id} className="rounded-xl border border-line bg-paper/60 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-ink">{card.front}</p>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFlashcard(card)}
                        className="shrink-0 text-muted hover:text-red-500 cursor-pointer"
                        aria-label="Excluir flashcard"
                      >
                        <FiTrash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="mt-1.5 border-t border-line/60 pt-1.5 text-xs text-muted">{card.back}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
