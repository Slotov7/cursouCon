import { useMemo, useState } from "react";
import {
  getDesktopErrorMessage,
  reuseSubjectInPreparation,
} from "../../shared/desktop/commands";
import type {
  PreparationSummary,
  SubjectSummary,
} from "../../shared/desktop/contracts";
import {
  buttonSecondaryClass,
  Eyebrow,
  fieldClass,
  selectClass,
} from "../../shared/ui/primitives";

type SubjectReusePanelProps = {
  targetPreparationId: string;
  preparations: PreparationSummary[];
  allSubjects: SubjectSummary[];
  targetSubjects: SubjectSummary[];
  onReused: (message: string) => void;
};

export function SubjectReusePanel({
  targetPreparationId,
  preparations,
  allSubjects,
  targetSubjects,
  onReused,
}: SubjectReusePanelProps) {
  const [sourceSubjectId, setSourceSubjectId] = useState("");
  const [targetParentId, setTargetParentId] = useState("");
  const [isReusing, setIsReusing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preparationNameById = useMemo(
    () => new Map(preparations.map((prep) => [prep.id, prep.name])),
    [preparations],
  );

  const reusableSubjects = useMemo(
    () => allSubjects.filter((subject) => subject.preparationId !== targetPreparationId),
    [allSubjects, targetPreparationId],
  );

  if (reusableSubjects.length === 0) {
    return null;
  }

  const handleReuse = async () => {
    if (!sourceSubjectId || isReusing) return;
    setIsReusing(true);
    setError(null);
    try {
      const result = await reuseSubjectInPreparation({
        sourceSubjectId,
        targetPreparationId,
        targetParentId: targetParentId || null,
      });
      setSourceSubjectId("");
      setTargetParentId("");
      onReused(
        `Assunto "${result.subject.name}" reaproveitado nesta preparação (${result.linkedQuestionCount} questão(ões) e ${result.linkedMaterialCount} material(is) vinculados sem duplicar tentativas; cobertura independente).`,
      );
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsReusing(false);
    }
  };

  return (
    <details
      className="rounded-2xl border border-line bg-card p-4 shadow-xs lg:p-5"
      aria-labelledby="subject-reuse-title"
    >
      <summary className="cursor-pointer list-none marker:hidden">
        <Eyebrow>Reaproveitamento entre editais</Eyebrow>
        <h3 id="subject-reuse-title" className="mt-1 font-heading text-base font-bold text-ink">
          Reaproveitar assunto de outra preparação
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Vincula as mesmas questões e materiais sem duplicar tentativas nem arquivos, mantendo a cobertura separada.
        </p>
      </summary>
      <div className="mt-4 grid gap-4 border-t border-line pt-4">

      {error && (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldClass}>
          Assunto de outra preparação
          <select
            className={selectClass}
            value={sourceSubjectId}
            onChange={(event) => setSourceSubjectId(event.target.value)}
            disabled={isReusing}
          >
            <option value="">Escolha um assunto</option>
            {reusableSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name} — {preparationNameById.get(subject.preparationId) ?? "Outra preparação"}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldClass}>
          Colocar dentro de <span className="font-normal text-muted">(opcional)</span>
          <select
            className={selectClass}
            value={targetParentId}
            onChange={(event) => setTargetParentId(event.target.value)}
            disabled={isReusing}
          >
            <option value="">Nível principal (disciplina)</option>
            {targetSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          className={buttonSecondaryClass}
          onClick={() => void handleReuse()}
          disabled={isReusing || !sourceSubjectId}
        >
          {isReusing ? "Reaproveitando..." : "Reaproveitar assunto nesta preparação"}
        </button>
      </div>
      </div>
    </details>
  );
}
