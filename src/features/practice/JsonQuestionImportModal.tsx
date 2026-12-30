import { useState } from "react";
import {
  getDesktopErrorMessage,
  importQuestions,
  importQuestionsText,
  pickQuestionImportFile,
  previewQuestionImport,
  previewQuestionImportText,
} from "../../shared/desktop/commands";
import type {
  QuestionImportOptions,
  QuestionImportPreview,
  QuestionImportResult,
  StudyPlan,
} from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  selectClass,
  textareaClass,
} from "../../shared/ui/primitives";
import { buildAiExtractionPrompt, EXAMPLE_QUESTIONS_JSON } from "./jsonImportPrompt";

type JsonImportMode = "paste" | "file";

type JsonQuestionImportModalProps = {
  plan: StudyPlan | null;
  onImported: (result: QuestionImportResult) => void;
  onClose: () => void;
};

function formatPreviewAnswerKey(key: string | null): string {
  if (!key) return "Sem gabarito";
  if (key === "true") return "Certo";
  if (key === "false") return "Errado";
  return key;
}

function formatPreviewType(type: string | null): string {
  if (type === "true_false") return "C/E";
  if (type === "multiple_choice") return "Múltipla";
  return "—";
}

export function JsonQuestionImportModal({
  plan,
  onImported,
  onClose,
}: JsonQuestionImportModalProps) {
  const [mode, setMode] = useState<JsonImportMode>("paste");
  const [jsonText, setJsonText] = useState("");
  const [filePath, setFilePath] = useState<string | null>(null);
  const [requireAnswerKey, setRequireAnswerKey] = useState(true);
  const [fallbackSubjectId, setFallbackSubjectId] = useState("");
  const [preview, setPreview] = useState<QuestionImportPreview | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [showExample, setShowExample] = useState(false);

  const subjectNames = (plan?.subjects ?? []).map((subject) => subject.name);

  const currentOptions = (
    override?: Partial<QuestionImportOptions>,
  ): QuestionImportOptions => ({
    requireAnswerKey: override?.requireAnswerKey ?? requireAnswerKey,
    fallbackSubjectId:
      override?.fallbackSubjectId !== undefined
        ? override.fallbackSubjectId
        : fallbackSubjectId || null,
  });

  const runPreview = async (
    targetMode: JsonImportMode,
    targetText: string,
    targetPath: string | null,
    options: QuestionImportOptions,
  ) => {
    setIsAnalyzing(true);
    setError(null);
    try {
      const nextPreview =
        targetMode === "paste"
          ? await previewQuestionImportText(targetText, options)
          : targetPath
            ? await previewQuestionImport(targetPath, options)
            : null;
      setPreview(nextPreview);
    } catch (failure: unknown) {
      setPreview(null);
      setError(getDesktopErrorMessage(failure));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePickFile = async () => {
    setError(null);
    try {
      const picked = await pickQuestionImportFile();
      if (!picked) return;
      setFilePath(picked);
      await runPreview("file", jsonText, picked, currentOptions());
    } catch (failure: unknown) {
      setError(getDesktopErrorMessage(failure));
    }
  };

  const handleOptionChange = (patch: Partial<QuestionImportOptions>) => {
    if (patch.requireAnswerKey !== undefined) {
      setRequireAnswerKey(patch.requireAnswerKey);
    }
    if (patch.fallbackSubjectId !== undefined) {
      setFallbackSubjectId(patch.fallbackSubjectId ?? "");
    }
    const nextOptions = currentOptions(patch);
    const hasSource = mode === "paste" ? jsonText.trim().length > 0 : Boolean(filePath);
    if (preview && hasSource) {
      void runPreview(mode, jsonText, filePath, nextOptions);
    }
  };

  const handleCopy = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedNotice(`${label} copiado para a área de transferência.`);
      window.setTimeout(() => setCopiedNotice(null), 3500);
    } catch {
      setError("Não foi possível copiar automaticamente. Abra o modelo e copie manualmente.");
      setShowExample(true);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.valid === 0 || isImporting) return;
    setIsImporting(true);
    setError(null);
    try {
      const options = currentOptions();
      const result =
        mode === "paste"
          ? await importQuestionsText(jsonText, preview.fileHash, options)
          : filePath
            ? await importQuestions(filePath, preview.fileHash, options)
            : null;
      if (result) {
        onImported(result);
      }
    } catch (failure: unknown) {
      setError(getDesktopErrorMessage(failure));
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <section
      className="glass-card rounded-2xl border border-blue-500/30 p-5 sm:p-6 shadow-xl ring-1 ring-black/5 dark:ring-white/10"
      aria-labelledby="json-import-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3 mb-4">
        <div>
          <Eyebrow>Importação JSON</Eyebrow>
          <h3 id="json-import-title" className="font-heading text-lg font-bold text-ink">
            Importar questões com gabarito
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Cole o JSON gerado a partir da sua prova (aceita bloco <code className="font-mono">```json</code>) ou escolha um arquivo <code className="font-mono">.json</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isImporting}
          className={buttonSecondaryClass}
        >
          Fechar
        </button>
      </div>

      {/* Mode Tabs + AI Prompt Helper */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="inline-flex rounded-xl border border-line bg-paper p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paste"}
            onClick={() => {
              setMode("paste");
              setPreview(null);
              setError(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === "paste" ? "bg-blue-600 text-white" : "text-muted hover:text-ink"
            }`}
          >
            Colar JSON
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "file"}
            onClick={() => {
              setMode("file");
              setPreview(null);
              setError(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              mode === "file" ? "bg-blue-600 text-white" : "text-muted hover:text-ink"
            }`}
          >
            Arquivo .json
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy(buildAiExtractionPrompt(subjectNames), "Prompt para IA")}
            className={buttonSecondaryClass}
            title="Copia um prompt pronto já com os assuntos do seu espaço e exigindo gabarito"
          >
            Copiar prompt para IA
          </button>
          <button
            type="button"
            onClick={() => void handleCopy(EXAMPLE_QUESTIONS_JSON, "Modelo JSON")}
            className={buttonQuietClass}
          >
            Copiar modelo JSON
          </button>
          <button
            type="button"
            onClick={() => setShowExample((current) => !current)}
            className={buttonQuietClass}
          >
            {showExample ? "Ocultar modelo" : "Ver modelo"}
          </button>
        </div>
      </div>

      {copiedNotice && (
        <p role="status" className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {copiedNotice}
        </p>
      )}

      {showExample && (
        <pre className="mb-4 max-h-56 overflow-auto rounded-xl border border-line bg-paper p-3 text-[11px] font-mono text-ink">
          {EXAMPLE_QUESTIONS_JSON}
        </pre>
      )}

      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {/* Input Area */}
      <div className="grid gap-4">
        {mode === "paste" ? (
          <div className="grid gap-2">
            <label className="grid gap-1.5 text-xs font-semibold text-ink">
              Cole aqui o JSON das questões
              <textarea
                className={`${textareaClass} font-mono text-xs`}
                rows={8}
                value={jsonText}
                onChange={(event) => {
                  setJsonText(event.target.value);
                  if (preview) setPreview(null);
                }}
                placeholder='{"banca": "FGV", "ano": 2025, "questoes": [{"tipo": "multipla_escolha", "assunto": "Língua Portuguesa", "enunciado": "...", "alternativas": {"A": "...", "B": "..."}, "gabarito": "A"}]}'
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runPreview("paste", jsonText, null, currentOptions())}
                disabled={isAnalyzing || !jsonText.trim()}
                className={buttonPrimaryClass}
              >
                {isAnalyzing ? "Analisando JSON..." : "Analisar prévia"}
              </button>
              {jsonText && (
                <button
                  type="button"
                  onClick={() => {
                    setJsonText("");
                    setPreview(null);
                    setError(null);
                  }}
                  className={buttonQuietClass}
                  disabled={isAnalyzing || isImporting}
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line bg-paper/60 p-4">
            <button
              type="button"
              onClick={() => void handlePickFile()}
              disabled={isAnalyzing || isImporting}
              className={buttonPrimaryClass}
            >
              {isAnalyzing ? "Analisando arquivo..." : filePath ? "Trocar arquivo JSON" : "Escolher arquivo .json"}
            </button>
            {filePath ? (
              <p className="min-w-0 flex-1 break-all text-xs text-muted">
                <strong className="text-ink">Arquivo:</strong> {filePath}
              </p>
            ) : (
              <p className="text-xs text-muted">
                Aceita formato CursouCon, objeto com <code className="font-mono">questoes</code> ou lista JSON.
              </p>
            )}
          </div>
        )}

        {/* Import Options */}
        <div className="grid gap-3 rounded-xl border border-line bg-paper/50 p-3.5 sm:grid-cols-2 sm:items-center">
          <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={requireAnswerKey}
              onChange={(event) =>
                handleOptionChange({ requireAnswerKey: event.target.checked })
              }
            />
            <span>
              <strong className="block font-semibold">Exigir gabarito em todas as questões</strong>
              <span className="text-muted">
                Bloqueia questões sem gabarito para você não importar prova incompleta.
              </span>
            </span>
          </label>

          <label className="grid gap-1 text-xs font-semibold text-ink">
            Assunto padrão (se o assunto do JSON não existir no plano)
            <select
              className={selectClass}
              value={fallbackSubjectId}
              onChange={(event) =>
                handleOptionChange({ fallbackSubjectId: event.target.value || null })
              }
            >
              <option value="">Sem vínculo automático (manter apenas os reconhecidos)</option>
              {(plan?.subjects ?? []).map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Preview Summary & Items */}
        {preview && (
          <div className="grid gap-4 border-t border-line pt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-paper p-3 text-center">
                <span className="text-[11px] font-semibold text-muted">Total Detectado</span>
                <p className="mt-0.5 font-mono text-xl font-bold text-ink">{preview.total}</p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Válidas para Importar
                </span>
                <p className="mt-0.5 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-300">
                  {preview.valid}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Duplicadas
                </span>
                <p className="mt-0.5 font-mono text-xl font-bold text-amber-700 dark:text-amber-300">
                  {preview.duplicates}
                </p>
              </div>
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-center">
                <span className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                  Inválidas
                </span>
                <p className="mt-0.5 font-mono text-xl font-bold text-red-700 dark:text-red-300">
                  {preview.invalid}
                </p>
              </div>
            </div>

            {preview.missingAnswerKey > 0 && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300">
                {preview.missingAnswerKey} questão(ões) sem gabarito detectada(s).
                {requireAnswerKey
                  ? " Elas foram marcadas como inválidas porque a exigência de gabarito está ativa."
                  : " Elas serão importadas sem gabarito."}
              </p>
            )}

            {preview.unmatchedSubjects.length > 0 && (
              <p className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-xs text-ink">
                <strong>Assunto(s) do JSON não encontrado(s) no seu plano:</strong>{" "}
                {preview.unmatchedSubjects.join(", ")}.{" "}
                {fallbackSubjectId
                  ? "As questões desses assuntos serão vinculadas ao assunto padrão selecionado."
                  : "Escolha um assunto padrão acima ou importe sem vínculo."}
              </p>
            )}

            {preview.items.length > 0 && (
              <div className="grid gap-2">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span className="font-semibold text-ink">
                    Prévia das questões ({preview.items.length}
                    {preview.total > preview.items.length ? ` de ${preview.total}` : ""})
                  </span>
                  <span>Confira gabarito e assunto antes de salvar</span>
                </div>
                <div className="max-h-72 overflow-y-auto rounded-xl border border-line bg-paper divide-y divide-line">
                  {preview.items.map((item) => (
                    <div key={item.index} className="grid gap-1 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-muted">#{item.index}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            item.status === "valid"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : item.status === "duplicate"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-red-500/15 text-red-700 dark:text-red-300"
                          }`}
                        >
                          {item.status === "valid"
                            ? "Válida"
                            : item.status === "duplicate"
                              ? "Duplicada"
                              : "Inválida"}
                        </span>
                        <span className="rounded-md border border-line bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          {formatPreviewType(item.questionType)}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            item.answerKey
                              ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                              : "bg-red-500/10 text-red-600 dark:text-red-400"
                          }`}
                        >
                          Gabarito: {formatPreviewAnswerKey(item.answerKey)}
                        </span>
                        {item.resolvedSubjectName ? (
                          <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Assunto: {item.resolvedSubjectName}
                          </span>
                        ) : item.subjectName ? (
                          <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Sem vínculo ({item.subjectName})
                          </span>
                        ) : null}
                        {(item.board || item.examYear) && (
                          <span className="text-[10px] text-muted">
                            {[item.board, item.examYear].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {item.statementPreview && (
                        <p className="text-ink/90 line-clamp-2">{item.statementPreview}</p>
                      )}
                      {item.issueMessage && (
                        <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                          {item.issueMessage}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={onClose}
                className={buttonQuietClass}
                disabled={isImporting}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                disabled={isImporting || preview.valid === 0}
                className={buttonPrimaryClass}
              >
                {isImporting
                  ? "Importando..."
                  : `Confirmar Importação (${preview.valid} questões)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
