import { useMemo, useState } from "react";
import type {
  PreparationSummary,
  SubjectSummary,
} from "../../shared/desktop/contracts";
import { Eyebrow, fieldClass, selectClass } from "../../shared/ui/primitives";
import { compareNoticeStructures } from "./noticeComparison";

type NoticeComparisonPanelProps = {
  currentPreparation: PreparationSummary;
  preparations: PreparationSummary[];
  allSubjects: SubjectSummary[];
};

export function NoticeComparisonPanel({
  currentPreparation,
  preparations,
  allSubjects,
}: NoticeComparisonPanelProps) {
  const otherPreparations = useMemo(
    () => preparations.filter((prep) => prep.id !== currentPreparation.id),
    [preparations, currentPreparation.id],
  );
  const [previousPreparationId, setPreviousPreparationId] = useState("");

  const activePreviousId =
    previousPreparationId && otherPreparations.some((prep) => prep.id === previousPreparationId)
      ? previousPreparationId
      : (otherPreparations[0]?.id ?? "");

  const comparison = useMemo(() => {
    if (!activePreviousId) return null;
    const previousSubjects = allSubjects
      .filter((subject) => subject.preparationId === activePreviousId)
      .map((subject) => ({ id: subject.id, name: subject.name }));
    const nextSubjects = allSubjects
      .filter((subject) => subject.preparationId === currentPreparation.id)
      .map((subject) => ({ id: subject.id, name: subject.name }));
    return compareNoticeStructures(previousSubjects, nextSubjects);
  }, [activePreviousId, allSubjects, currentPreparation.id]);

  if (otherPreparations.length === 0) {
    return null;
  }

  return (
    <details
      className="rounded-2xl border border-line bg-card p-4 shadow-xs lg:p-5"
      aria-labelledby="notice-comparison-title"
    >
      <summary className="cursor-pointer list-none marker:hidden">
        <Eyebrow>Comparação entre editais</Eyebrow>
        <h3 id="notice-comparison-title" className="mt-1 font-heading text-base font-bold text-ink">
          Comparar edital anterior com {currentPreparation.name}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Mostra inclusões, remoções e correspondências sugeridas entre duas preparações.
        </p>
      </summary>
      <div className="mt-4 grid gap-4 border-t border-line pt-4">

      <label className={`${fieldClass} max-w-md`}>
        Preparação anterior (referência)
        <select
          className={selectClass}
          value={activePreviousId}
          onChange={(event) => setPreviousPreparationId(event.target.value)}
        >
          {otherPreparations.map((prep) => (
            <option key={prep.id} value={prep.id}>
              {prep.name}
            </option>
          ))}
        </select>
      </label>

      {comparison && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
            <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
              Inclusões no edital atual ({comparison.added.length})
            </h4>
            {comparison.added.length === 0 ? (
              <p className="mt-2 text-xs text-muted">Nenhum assunto novo identificado.</p>
            ) : (
              <ul className="mt-2 grid gap-1 text-xs text-ink">
                {comparison.added.map((item) => (
                  <li key={item.id}>+ {item.name}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
            <h4 className="text-xs font-bold text-amber-700 dark:text-amber-300">
              Remoções em relação ao anterior ({comparison.removed.length})
            </h4>
            {comparison.removed.length === 0 ? (
              <p className="mt-2 text-xs text-muted">Nenhum assunto removido.</p>
            ) : (
              <ul className="mt-2 grid gap-1 text-xs text-ink">
                {comparison.removed.map((item) => (
                  <li key={item.id}>− {item.name}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-3.5">
            <h4 className="text-xs font-bold text-blue-700 dark:text-blue-300">
              Correspondências ({comparison.correspondences.length})
            </h4>
            {comparison.correspondences.length === 0 ? (
              <p className="mt-2 text-xs text-muted">Nenhuma correspondência encontrada.</p>
            ) : (
              <ul className="mt-2 grid gap-1.5 text-xs text-ink">
                {comparison.correspondences.map((item) => (
                  <li key={`${item.previous.id}-${item.next.id}`}>
                    <span className="font-semibold">{item.next.name}</span>
                    {item.kind === "suggested" ? (
                      <span className="block text-[11px] text-muted">
                        Sugerida a partir de "{item.previous.name}" (conferir)
                      </span>
                    ) : (
                      <span className="ml-1.5 text-[11px] text-muted">(exata)</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      </div>
    </details>
  );
}
