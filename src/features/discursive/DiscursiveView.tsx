import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  answerDiscursiveQuestion,
  createDiscursiveQuestion,
  deleteDiscursiveQuestion,
  getDesktopErrorMessage,
  getDiscursiveQuestions,
  updateDiscursiveQuestion,
} from "../../shared/desktop/commands";
import type {
  CreateDiscursiveQuestionRequest,
  DiscursiveQuestionSummary,
  DiscursiveSelfAssessment,
  StudyPlan,
} from "../../shared/desktop/contracts";
import { MarkdownContent } from "../../shared/ui/MarkdownContent";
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

type DiscursiveViewProps = {
  plan: StudyPlan | null;
  refreshKey: number;
};

const SELF_ASSESSMENT_LABELS: Record<DiscursiveSelfAssessment, string> = {
  weak: "Preciso revisar",
  partial: "Parcial",
  strong: "Dominei a resposta",
};

export function DiscursiveView({ plan, refreshKey }: DiscursiveViewProps) {
  const [questions, setQuestions] = useState<DiscursiveQuestionSummary[]>([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAnswering, setIsAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const [statement, setStatement] = useState("");
  const [reference, setReference] = useState("");
  const [rubric, setRubric] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [response, setResponse] = useState("");
  const [selfAssessment, setSelfAssessment] = useState<DiscursiveSelfAssessment>("partial");
  const [responseDrafts, setResponseDrafts] = useState<Record<string, { response: string; assessment: DiscursiveSelfAssessment }>>({});
  const responseStartedAt = useRef(Date.now());

  const primaryPreparation =
    plan?.preparations.find((preparation) => preparation.isPrimary) ?? plan?.preparations[0] ?? null;
  const subjects = plan?.subjects.filter((subject) => subject.preparationId === primaryPreparation?.id) ?? [];
  const selectedQuestion = questions.find((question) => question.id === selectedQuestionId) ?? null;

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getDiscursiveQuestions()
      .then((loadedQuestions) => {
        if (cancelled) return;
        setQuestions(loadedQuestions);
        setSelectedQuestionId((currentId) =>
          currentId && loadedQuestions.some((question) => question.id === currentId)
            ? currentId
            : loadedQuestions[0]?.id ?? null,
        );
        setError(null);
      })
      .catch((operationError: unknown) => {
        if (!cancelled) setError(getDesktopErrorMessage(operationError));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, retryVersion]);

  const responseDraftsRef = useRef(responseDrafts);
  responseDraftsRef.current = responseDrafts;

  // Keep separate unfinished answers so switching prompts cannot lose or mix them.
  useEffect(() => {
    const draft = selectedQuestionId ? responseDraftsRef.current[selectedQuestionId] : undefined;
    setResponse(draft?.response ?? "");
    setSelfAssessment(draft?.assessment ?? "partial");
    responseStartedAt.current = Date.now();
  }, [selectedQuestionId]);

  const updateResponseDraft = (nextResponse: string) => {
    setResponse(nextResponse);
    if (!selectedQuestionId) return;
    setResponseDrafts((previous) => ({
      ...previous,
      [selectedQuestionId]: { response: nextResponse, assessment: selfAssessment },
    }));
  };

  const updateAssessmentDraft = (nextAssessment: DiscursiveSelfAssessment) => {
    setSelfAssessment(nextAssessment);
    if (!selectedQuestionId) return;
    setResponseDrafts((previous) => ({
      ...previous,
      [selectedQuestionId]: { response, assessment: nextAssessment },
    }));
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError(null);
    setMessage(null);
    if (!statement.trim()) {
      setFormError("Escreva o enunciado da questão.");
      return;
    }
    const request: CreateDiscursiveQuestionRequest = {
      statementMarkdown: statement,
      referenceMarkdown: reference.trim() || null,
      rubricMarkdown: rubric.trim() || null,
      sourceName: sourceName.trim() || null,
      board: null,
      organization: null,
      role: null,
      examYear: null,
      subjectId: subjectId || null,
    };
    setIsSaving(true);
    try {
      if (editingQuestionId) {
        const updated = await updateDiscursiveQuestion({
          id: editingQuestionId,
          ...request,
        });
        setQuestions((previous) => previous.map((q) => (q.id === updated.id ? updated : q)));
        setSelectedQuestionId(updated.id);
        setMessage("Questão discursiva atualizada.");
      } else {
        const created = await createDiscursiveQuestion(request);
        setQuestions((previous) => [created, ...previous]);
        setSelectedQuestionId(created.id);
        setMessage("Questão salva neste espaço.");
      }
      setIsFormOpen(false);
      setEditingQuestionId(null);
      setStatement("");
      setReference("");
      setRubric("");
      setSourceName("");
    } catch (operationError: unknown) {
      setFormError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (isDeleting) return;
    setIsDeleting(true);
    setError(null);
    setMessage(null);
    try {
      await deleteDiscursiveQuestion(id);
      const next = questions.filter((q) => q.id !== id);
      setQuestions(next);
      if (selectedQuestionId === id) {
        setSelectedQuestionId(next[0]?.id ?? null);
      }
      if (editingQuestionId === id) {
        setEditingQuestionId(null);
        setIsFormOpen(false);
      }
      setConfirmingDeleteId(null);
      setMessage("Questão discursiva excluída.");
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAnswer = async (elapsedSecondsOverride?: number): Promise<boolean> => {
    if (isAnswering) return false;
    if (!selectedQuestion || !response.trim()) {
      setError("Escreva uma resposta antes de salvar a tentativa.");
      return false;
    }
    setIsAnswering(true);
    setError(null);
    setMessage(null);
    try {
      const elapsedSeconds =
        elapsedSecondsOverride !== undefined
          ? Math.max(0, Math.floor(elapsedSecondsOverride))
          : Math.max(0, Math.floor((Date.now() - responseStartedAt.current) / 1000));
      const saved = await answerDiscursiveQuestion({
        questionId: selectedQuestion.id,
        responseMarkdown: response,
        selfAssessment,
        elapsedSeconds,
      });
      setQuestions((previous) => previous.map((question) => question.id === saved.question.id ? saved.question : question));
      setResponse("");
      responseStartedAt.current = Date.now();
      setResponseDrafts((previous) => {
        const next = { ...previous };
        delete next[selectedQuestion.id];
        return next;
      });
      setMessage("Sua resposta foi salva.");
      return true;
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
      return false;
    } finally {
      setIsAnswering(false);
    }
  };

  const openNewForm = () => {
    setFormError(null);
    setMessage(null);
    setEditingQuestionId(null);
    setStatement("");
    setReference("");
    setRubric("");
    setSourceName("");
    setSubjectId(subjects[0]?.id ?? "");
    setIsFormOpen(true);
  };

  const openEditForm = (question: DiscursiveQuestionSummary) => {
    setFormError(null);
    setMessage(null);
    setEditingQuestionId(question.id);
    setStatement(question.statementMarkdown);
    setReference(question.referenceMarkdown ?? "");
    setRubric(question.rubricMarkdown ?? "");
    setSourceName(question.sourceName ?? "");
    setSubjectId(question.subjectId ?? "");
    setIsFormOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById("new-discursive-title")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  return (
    <div className="grid gap-6">
      <section className="glass-hero relative overflow-hidden rounded-3xl border border-white/12 p-6 text-white shadow-xl lg:p-8">
        <div className="relative z-10 grid max-w-4xl gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-amber-400/30 bg-amber-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-200">Discursivas</span>
            <span className="text-xs font-medium text-slate-300/85">Treino de respostas abertas</span>
          </div>
          <div>
            <h2 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white lg:text-3xl">Questões discursivas</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200/85">Escreva sua resposta e avalie como foi. Se tiver, compare com a referência e os critérios de correção.</p>
          </div>
          <button type="button" onClick={openNewForm} className={`${buttonPrimaryClass} justify-self-start`}>+ Adicionar questão</button>
        </div>
      </section>

      {error && <InlineNotice tone="error" message={error} onClose={() => setError(null)} />}
      {message && <InlineNotice tone="success" message={message} onClose={() => setMessage(null)} />}

      {isFormOpen && (
        <section className="grid gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5" aria-labelledby="new-discursive-title">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Eyebrow>{editingQuestionId ? "Editar questão" : "Nova questão"}</Eyebrow>
              <h3 id="new-discursive-title" className="mt-1 font-heading text-lg font-bold text-ink">
                {editingQuestionId ? "Editar questão discursiva" : "Adicionar questão discursiva"}
              </h3>
            </div>
            <button type="button" className={buttonQuietClass} onClick={() => { setIsFormOpen(false); setEditingQuestionId(null); }}>Fechar</button>
          </div>
          <form className="grid gap-4" onSubmit={handleCreate}>
            <label className={fieldClass}>Enunciado da questão<textarea className={textareaClass} value={statement} onChange={(event) => setStatement(event.target.value)} maxLength={50000} rows={6} placeholder="Cole ou escreva a proposta de redação ou estudo de caso." /></label>
            <details className="rounded-xl border border-line bg-paper/60 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-ink">Referência, critérios e assunto (opcional)</summary>
            <div className="mt-3 grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={fieldClass}>Referência esperada<textarea className={textareaClass} value={reference} onChange={(event) => setReference(event.target.value)} maxLength={50000} rows={5} /></label>
              <label className={fieldClass}>Rubrica de correção<textarea className={textareaClass} value={rubric} onChange={(event) => setRubric(event.target.value)} maxLength={50000} rows={5} /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={fieldClass}>Assunto<select className={selectClass} value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">Sem assunto</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
              <label className={fieldClass}>Fonte<input className={inputClass} value={sourceName} onChange={(event) => setSourceName(event.target.value)} maxLength={240} placeholder="Ex.: questão de prova" /></label>
            </div>
            </div>
            </details>
            {formError && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">{formError}</p>}
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <button type="button" className={buttonQuietClass} onClick={() => { setIsFormOpen(false); setEditingQuestionId(null); }} disabled={isSaving}>Cancelar</button>
              <button type="submit" className={buttonPrimaryClass} disabled={isSaving}>
                {isSaving ? "Salvando..." : editingQuestionId ? "Salvar alterações" : "Salvar questão"}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className={`grid gap-6 ${questions.length > 0 ? "xl:grid-cols-[280px_minmax(0,1fr)]" : ""}`}>
        <section className="grid content-start gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs" aria-labelledby="discursive-list-title">
          <div className="flex items-center justify-between"><div><Eyebrow>Banco local</Eyebrow><h3 id="discursive-list-title" className="mt-1 font-heading text-lg font-bold text-ink">Questões abertas</h3></div>{isLoading && <span className="text-[11px] text-muted">Carregando...</span>}</div>
          {!isLoading && questions.length === 0 && <div className="rounded-xl border border-dashed border-line bg-paper/60 p-5 text-center"><p className="text-sm font-semibold text-ink">Nenhuma questão discursiva ainda.</p><p className="mt-1 text-xs text-muted">Use + Adicionar questão acima para cadastrar a primeira.</p></div>}
          <div className="grid max-h-[620px] gap-2 overflow-y-auto pr-1">{questions.map((question) => <button key={question.id} type="button" disabled={isAnswering} onClick={() => setSelectedQuestionId(question.id)} className={`grid gap-2 rounded-xl border p-3 text-left transition-colors ${question.id === selectedQuestionId ? "border-amber-500/50 bg-amber-500/10" : "border-line bg-paper/60 hover:border-muted/60 hover:bg-paper"}`}><span className="line-clamp-2 text-sm font-bold text-ink">{question.statementMarkdown.split("\n")[0]}</span><span className="flex justify-between gap-2 text-[11px] text-muted"><span>{question.subjectName ?? "Sem assunto"}</span><span>{question.attemptsCount} {question.attemptsCount === 1 ? "tentativa" : "tentativas"}</span></span></button>)}</div>
          {!isLoading && error && <button type="button" className={`${buttonSecondaryClass} w-full`} onClick={() => setRetryVersion((version) => version + 1)}>Tentar novamente</button>}
        </section>

        {questions.length > 0 && <section className="min-w-0 rounded-2xl border border-line bg-card p-5 shadow-xs lg:p-7">
          {selectedQuestion && (
            <div className="mb-4 flex flex-wrap items-center justify-end gap-2 border-b border-line pb-3">
              <button
                type="button"
                className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs`}
                onClick={() => openEditForm(selectedQuestion)}
                disabled={isAnswering || isDeleting}
              >
                Editar questão
              </button>
              {confirmingDeleteId === selectedQuestion.id ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-1 text-xs" role="alert">
                  <span className="font-semibold text-danger">Excluir esta questão e suas tentativas?</span>
                  <button
                    type="button"
                    className={`${buttonPrimaryClass} min-h-7 bg-red-600 hover:bg-red-500 px-2.5 py-0.5 text-xs`}
                    onClick={() => void handleDeleteQuestion(selectedQuestion.id)}
                    disabled={isDeleting}
                  >
                    {isDeleting ? "Excluindo..." : "Confirmar"}
                  </button>
                  <button
                    type="button"
                    className={`${buttonQuietClass} min-h-7 px-2 py-0.5 text-xs`}
                    onClick={() => setConfirmingDeleteId(null)}
                    disabled={isDeleting}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${buttonQuietClass} min-h-8 px-2.5 py-1 text-xs text-danger hover:bg-danger-soft`}
                  onClick={() => setConfirmingDeleteId(selectedQuestion.id)}
                  disabled={isAnswering || isDeleting}
                >
                  Excluir questão
                </button>
              )}
            </div>
          )}
          {selectedQuestion && <DiscursiveRunner question={selectedQuestion} isSaving={isAnswering} response={response} selfAssessment={selfAssessment} onResponseChange={updateResponseDraft} onSelfAssessmentChange={updateAssessmentDraft} onSave={handleAnswer} />}
        </section>}
      </div>
    </div>
  );
}

type DiscursiveRunnerProps = {
  question: DiscursiveQuestionSummary;
  isSaving: boolean;
  response: string;
  selfAssessment: DiscursiveSelfAssessment;
  onResponseChange: (value: string) => void;
  onSelfAssessmentChange: (value: DiscursiveSelfAssessment) => void;
  onSave: (elapsedSeconds: number) => Promise<boolean>;
};

function DiscursiveRunner({ question, isSaving, response, selfAssessment, onResponseChange, onSelfAssessmentChange, onSave }: DiscursiveRunnerProps) {
  const [step, setStep] = useState<"write" | "evaluate">("write");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setStep("write");
    setElapsedSeconds(0);
  }, [question.id]);

  useEffect(() => {
    if (step !== "write") return;
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [step, question.id]);

  const formattedElapsed = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <Eyebrow>{question.subjectName ?? "Sem assunto"}</Eyebrow>
          <h3 className="mt-2 font-heading text-xl font-bold text-ink">Enunciado</h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-line bg-paper px-3 py-1 font-mono text-xs font-semibold text-ink tabular-nums" title="Tempo na resposta atual">
            ⏱ {formattedElapsed}
          </span>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            {step === "write" ? "Etapa 1/2 · Escrever" : "Etapa 2/2 · Comparar e avaliar"}
          </span>
        </div>
      </div>
      <MarkdownContent source={question.statementMarkdown} className="question-body font-reading text-[1.05rem] font-medium leading-[1.7] text-ink" />

      {step === "write" ? (
        <div className="grid gap-3 rounded-xl border border-line bg-paper/60 p-4">
          <label className={fieldClass}>
            Sua resposta
            <textarea
              className={textareaClass}
              value={response}
              onChange={(event) => onResponseChange(event.target.value)}
              maxLength={50000}
              rows={9}
              placeholder="Estruture sua resposta, cite fundamentos e conclua."
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted">Escreva primeiro sem olhar a referência; depois compare e autoavalie.</span>
            <button
              type="button"
              className={buttonPrimaryClass}
              onClick={() => setStep("evaluate")}
              disabled={!response.trim()}
            >
              Comparar com referência e avaliar →
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="grid content-start gap-2 rounded-xl border border-line bg-card p-4">
              <h4 className="text-xs font-bold uppercase tracking-wide text-ink">Sua resposta</h4>
              <MarkdownContent source={response} />
            </section>
            <div className="grid content-start gap-3">
              <section className="grid gap-2 rounded-xl border border-emerald-500/25 bg-card p-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Referência esperada</h4>
                <div className="text-sm text-ink">{question.referenceMarkdown ? <MarkdownContent source={question.referenceMarkdown} /> : <span className="text-muted">Nenhuma referência cadastrada.</span>}</div>
              </section>
              <section className="grid gap-2 rounded-xl border border-line bg-card p-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-ink">Rubrica de correção</h4>
                <div className="text-sm text-ink">{question.rubricMarkdown ? <MarkdownContent source={question.rubricMarkdown} /> : <span className="text-muted">Nenhuma rubrica cadastrada.</span>}</div>
              </section>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
            <label className={`${fieldClass} min-w-52`}>
              Como você avalia sua resposta?
              <select
                className={selectClass}
                value={selfAssessment}
                onChange={(event) => onSelfAssessmentChange(event.target.value as DiscursiveSelfAssessment)}
              >
                {Object.entries(SELF_ASSESSMENT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonQuietClass} onClick={() => setStep("write")} disabled={isSaving}>
                ← Voltar para editar
              </button>
              <button
                type="button"
                className={buttonPrimaryClass}
                onClick={async () => {
                  const saved = await onSave(elapsedSeconds);
                  if (saved) {
                    setStep("write");
                    setElapsedSeconds(0);
                  }
                }}
                disabled={isSaving || !response.trim()}
              >
                {isSaving ? "Salvando..." : "Salvar tentativa"}
              </button>
            </div>
          </div>
        </div>
      )}

      {question.latestAttempt && (
        <section className="grid gap-3 rounded-xl border border-blue-500/25 bg-blue-500/5 p-4" aria-labelledby="latest-discursive-attempt-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 id="latest-discursive-attempt-title" className="text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">Última tentativa salva</h4>
            <span className="rounded-full border border-blue-500/25 bg-card px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300">{SELF_ASSESSMENT_LABELS[question.latestAttempt.selfAssessment]}</span>
          </div>
          <MarkdownContent source={question.latestAttempt.responseMarkdown} />
        </section>
      )}
    </div>
  );
}

function InlineNotice({ tone, message, onClose }: { tone: "error" | "success"; message: string; onClose: () => void }) {
  return <div className={`flex items-center justify-between gap-4 rounded-2xl border p-4 text-xs ${tone === "error" ? "border-red-500/30 bg-red-500/10 text-red-600" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"}`} role={tone === "error" ? "alert" : "status"}><span>{message}</span><button type="button" onClick={onClose} className="font-bold hover:underline">Fechar</button></div>;
}
