import { useState } from "react";
import {
  createSubject,
  getDesktopErrorMessage,
  getMaterialSource,
} from "../../shared/desktop/commands";
import type { MaterialSummary, SubjectSummary } from "../../shared/desktop/contracts";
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
import { extractNoticeDraft, type NoticeDisciplineDraft } from "./noticeStructure";

type NoticeStructureExtractorProps = {
  preparationId: string;
  referenceMaterialId: string | null;
  pdfMaterials: MaterialSummary[];
  existingSubjects: SubjectSummary[];
  onApplied: (message: string) => void;
};

export function NoticeStructureExtractor({
  preparationId,
  referenceMaterialId,
  pdfMaterials,
  existingSubjects,
  onApplied,
}: NoticeStructureExtractorProps) {
  const [selectedPdfId, setSelectedPdfId] = useState(referenceMaterialId ?? "");
  const [rawText, setRawText] = useState("");
  const [drafts, setDrafts] = useState<NoticeDisciplineDraft[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleExtractFromPdf = async () => {
    const targetId = selectedPdfId || referenceMaterialId || "";
    if (!targetId) {
      setError("Escolha um PDF importado ou cole o conteúdo programático do edital.");
      return;
    }
    setIsExtracting(true);
    setError(null);
    setInfo(null);
    try {
      const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      GlobalWorkerOptions.workerSrc = worker.default;
      const loadingTask = getDocument({ url: await getMaterialSource({ materialId: targetId }) });
      try {
        const pdf = await loadingTask.promise;
        if (pdf.numPages > 100) {
          throw new Error("O PDF tem mais de 100 páginas. Cole o trecho do conteúdo programático abaixo.");
        }
        const pages: string[] = [];
        for (let page = 1; page <= pdf.numPages; page += 1) {
          const content = await (await pdf.getPage(page)).getTextContent();
          pages.push(
            content.items
              .map((item) => ("str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : ""))
              .join(""),
          );
        }
        const extracted = pages.join("\n").slice(0, 200_000);
        setRawText(extracted);
        const parsed = extractNoticeDraft(extracted);
        setDrafts(parsed);
        setInfo(
          parsed.length > 0
            ? `${parsed.length} disciplina(s) sugerida(s) em rascunho. Nada foi salvo no plano ainda.`
            : "Nenhuma estrutura clara foi reconhecida no PDF. Cole o trecho do conteúdo programático para revisar.",
        );
      } finally {
        await loadingTask.destroy();
      }
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsExtracting(false);
    }
  };

  const handleGenerateDraftFromText = () => {
    setError(null);
    const parsed = extractNoticeDraft(rawText);
    setDrafts(parsed);
    setInfo(
      parsed.length > 0
        ? `${parsed.length} disciplina(s) sugerida(s) em rascunho. Revise e confirme antes de adicionar ao plano.`
        : "Cole o conteúdo programático com disciplinas e tópicos para gerar o rascunho.",
    );
  };

  const toggleDiscipline = (disciplineId: string) => {
    setDrafts((current) =>
      current.map((item) =>
        item.id === disciplineId ? { ...item, included: !item.included } : item,
      ),
    );
  };

  const updateDisciplineName = (disciplineId: string, name: string) => {
    setDrafts((current) =>
      current.map((item) => (item.id === disciplineId ? { ...item, name } : item)),
    );
  };

  const toggleTopic = (disciplineId: string, topicId: string) => {
    setDrafts((current) =>
      current.map((item) =>
        item.id === disciplineId
          ? {
              ...item,
              topics: item.topics.map((topic) =>
                topic.id === topicId ? { ...topic, included: !topic.included } : topic,
              ),
            }
          : item,
      ),
    );
  };

  const updateTopicName = (disciplineId: string, topicId: string, name: string) => {
    setDrafts((current) =>
      current.map((item) =>
        item.id === disciplineId
          ? {
              ...item,
              topics: item.topics.map((topic) =>
                topic.id === topicId ? { ...topic, name } : topic,
              ),
            }
          : item,
      ),
    );
  };

  const selectedCount = drafts.filter((item) => item.included && item.name.trim()).length;
  const selectedTopicsCount = drafts.reduce(
    (sum, item) =>
      item.included
        ? sum + item.topics.filter((topic) => topic.included && topic.name.trim()).length
        : sum,
    0,
  );

  const handleConfirmApply = async () => {
    const selectedDisciplines = drafts.filter((item) => item.included && item.name.trim());
    if (selectedDisciplines.length === 0) {
      setError("Marque pelo menos uma disciplina válida antes de confirmar.");
      return;
    }

    setIsSaving(true);
    setError(null);
    let createdDisciplines = 0;
    let createdTopics = 0;
    try {
      const existingRootByKey = new Map<string, SubjectSummary>();
      const existingChildKeys = new Set<string>();
      for (const subject of existingSubjects) {
        if (!subject.parentId) {
          existingRootByKey.set(subject.name.trim().toLocaleLowerCase("pt-BR"), subject);
        } else {
          existingChildKeys.add(
            `${subject.parentId}::${subject.name.trim().toLocaleLowerCase("pt-BR")}`,
          );
        }
      }

      for (const discipline of selectedDisciplines) {
        const disciplineName = discipline.name.trim();
        const key = disciplineName.toLocaleLowerCase("pt-BR");
        let parent = existingRootByKey.get(key);
        if (!parent) {
          parent = await createSubject({
            preparationId,
            name: disciplineName,
            parentId: null,
          });
          existingRootByKey.set(key, parent);
          createdDisciplines += 1;
        }

        for (const topic of discipline.topics) {
          if (!topic.included || !topic.name.trim()) continue;
          const topicName = topic.name.trim();
          const childKey = `${parent.id}::${topicName.toLocaleLowerCase("pt-BR")}`;
          if (existingChildKeys.has(childKey)) continue;
          await createSubject({
            preparationId,
            name: topicName,
            parentId: parent.id,
          });
          existingChildKeys.add(childKey);
          createdTopics += 1;
        }
      }

      setDrafts([]);
      setRawText("");
      setInfo(null);
      onApplied(
        `Estrutura confirmada no plano: ${createdDisciplines} disciplina(s) e ${createdTopics} subassunto(s) adicionados.`,
      );
    } catch (operationError: unknown) {
      if (createdDisciplines > 0 || createdTopics > 0) {
        onApplied(
          `Adição parcial: ${createdDisciplines} disciplina(s) e ${createdTopics} subassunto(s) foram salvos antes de um erro.`,
        );
      }
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <details
      className="rounded-2xl border border-line bg-card p-4 shadow-xs lg:p-5"
      aria-labelledby="notice-extractor-title"
    >
      <summary className="cursor-pointer list-none marker:hidden">
        <Eyebrow>Extração assistida</Eyebrow>
        <h3 id="notice-extractor-title" className="mt-1 font-heading text-base font-bold text-ink">
          Extrair estrutura do edital em rascunho
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Leia um PDF importado ou cole o conteúdo programático. Nada altera seu plano antes da confirmação.
        </p>
      </summary>
      <div className="mt-4 grid gap-4 border-t border-line pt-4">

      {error && (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="rounded-xl border border-blue-500/25 bg-blue-500/10 px-3 py-2 text-xs text-blue-700 dark:text-blue-300" role="status">
          {info}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className={fieldClass}>
          PDF do edital em Materiais
          <select
            className={selectClass}
            value={selectedPdfId}
            onChange={(event) => setSelectedPdfId(event.target.value)}
            disabled={isExtracting || isSaving}
          >
            <option value="">Escolha um PDF importado</option>
            {pdfMaterials.map((material) => (
              <option key={material.id} value={material.id}>
                {material.originalName}
                {material.id === referenceMaterialId ? " (edital de referência)" : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={buttonSecondaryClass}
          onClick={() => void handleExtractFromPdf()}
          disabled={isExtracting || isSaving || pdfMaterials.length === 0}
        >
          {isExtracting ? "Lendo PDF..." : "Ler texto do PDF"}
        </button>
      </div>

      <label className={fieldClass}>
        Conteúdo programático (cole ou ajuste antes de gerar o rascunho)
        <textarea
          className={textareaClass}
          rows={5}
          value={rawText}
          onChange={(event) => setRawText(event.target.value)}
          placeholder={"Ex.:\nBANCO DE DADOS\n1. Modelagem relacional; Normalização; SQL\nENGENHARIA DE SOFTWARE\n1.1 Requisitos; Testes; Arquitetura"}
          disabled={isExtracting || isSaving}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonSecondaryClass}
          onClick={handleGenerateDraftFromText}
          disabled={isExtracting || isSaving || !rawText.trim()}
        >
          Gerar rascunho editável
        </button>
        {drafts.length > 0 && (
          <button
            type="button"
            className={buttonQuietClass}
            onClick={() => {
              setDrafts([]);
              setInfo(null);
              setError(null);
            }}
            disabled={isSaving}
          >
            Descartar rascunho
          </button>
        )}
      </div>

      {drafts.length > 0 && (
        <div className="grid gap-3 rounded-xl border border-line bg-paper/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">
              Rascunho selecionado: {selectedCount} disciplina(s) e {selectedTopicsCount} subassunto(s)
            </p>
            <button
              type="button"
              className={buttonPrimaryClass}
              onClick={() => void handleConfirmApply()}
              disabled={isSaving || selectedCount === 0}
            >
              {isSaving ? "Adicionando ao plano..." : "Confirmar e adicionar ao plano"}
            </button>
          </div>

          <div className="grid max-h-80 gap-3 overflow-y-auto pr-1">
            {drafts.map((discipline) => (
              <div key={discipline.id} className="grid gap-2 rounded-xl border border-line bg-card p-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-blue-600"
                    checked={discipline.included}
                    onChange={() => toggleDiscipline(discipline.id)}
                    disabled={isSaving}
                    aria-label={`Incluir disciplina ${discipline.name}`}
                  />
                  <input
                    className={`${inputClass} font-semibold`}
                    value={discipline.name}
                    onChange={(event) => updateDisciplineName(discipline.id, event.target.value)}
                    disabled={isSaving || !discipline.included}
                  />
                </div>
                {discipline.topics.length > 0 && (
                  <div className="grid gap-1.5 pl-6">
                    {discipline.topics.map((topic) => (
                      <div key={topic.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-emerald-600"
                          checked={discipline.included && topic.included}
                          onChange={() => toggleTopic(discipline.id, topic.id)}
                          disabled={isSaving || !discipline.included}
                          aria-label={`Incluir assunto ${topic.name}`}
                        />
                        <input
                          className={`${inputClass} py-1 text-xs`}
                          value={topic.name}
                          onChange={(event) =>
                            updateTopicName(discipline.id, topic.id, event.target.value)
                          }
                          disabled={isSaving || !discipline.included || !topic.included}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </details>
  );
}
