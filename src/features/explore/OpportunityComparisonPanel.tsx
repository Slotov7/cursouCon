import { useMemo, useState } from "react";
import type {
  InterestProfile,
  OnlineContestSummary,
} from "../../shared/desktop/contracts";
import { Eyebrow, fieldClass, selectClass } from "../../shared/ui/primitives";
import { compareOpportunities } from "./opportunityComparison";

type OpportunityComparisonPanelProps = {
  opportunities: OnlineContestSummary[];
  profile: InterestProfile | null;
  studiedSubjectNames: string[];
};

export function OpportunityComparisonPanel({
  opportunities,
  profile,
  studiedSubjectNames,
}: OpportunityComparisonPanelProps) {
  const [firstId, setFirstId] = useState("");
  const [secondId, setSecondId] = useState("");

  const effectiveFirstId =
    firstId && opportunities.some((item) => item.id === firstId)
      ? firstId
      : (opportunities[0]?.id ?? "");
  const effectiveSecondId =
    secondId && secondId !== effectiveFirstId && opportunities.some((item) => item.id === secondId)
      ? secondId
      : (opportunities.find((item) => item.id !== effectiveFirstId)?.id ?? "");

  const selected = useMemo(
    () =>
      opportunities.filter(
        (item) => item.id === effectiveFirstId || item.id === effectiveSecondId,
      ),
    [effectiveFirstId, effectiveSecondId, opportunities],
  );

  const rows = useMemo(
    () => compareOpportunities(selected, profile, studiedSubjectNames),
    [profile, selected, studiedSubjectNames],
  );

  if (opportunities.length < 2) {
    return null;
  }

  return (
    <details className="rounded-2xl border border-line bg-card p-4 shadow-xs lg:p-5">
      <summary className="cursor-pointer list-none font-semibold text-ink marker:hidden">
        <Eyebrow>Comparação assistida</Eyebrow>
        <span className="mt-1 block font-heading text-base font-bold text-ink">
          Comparar oportunidades por perfil e conteúdo comum
        </span>
        <span className="mt-1 block text-xs font-normal text-muted">
          Exibe critérios utilizados e requisitos ainda não conferidos, sem afirmar elegibilidade definitiva.
        </span>
      </summary>

      <div className="mt-4 grid gap-4 border-t border-line pt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={fieldClass}>
            Oportunidade A
            <select
              className={selectClass}
              value={effectiveFirstId}
              onChange={(event) => setFirstId(event.target.value)}
            >
              {opportunities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldClass}>
            Oportunidade B
            <select
              className={selectClass}
              value={effectiveSecondId}
              onChange={(event) => setSecondId(event.target.value)}
            >
              {opportunities
                .filter((item) => item.id !== effectiveFirstId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </label>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((row) => (
            <article key={row.opportunityId} className="grid gap-3 rounded-xl border border-line bg-paper/60 p-4 text-xs">
              <div>
                <h4 className="font-heading text-sm font-bold text-ink">{row.name}</h4>
                <p className="mt-0.5 text-muted">
                  {[row.organization, row.role, row.location].filter(Boolean).join(" · ") || "Metadados parciais"}
                </p>
              </div>
              <div>
                <p className="font-semibold text-ink">Critérios do perfil atendidos</p>
                <p className="mt-1 text-muted">
                  {row.profileCriteriaMatched.length > 0
                    ? row.profileCriteriaMatched.join(" · ")
                    : "Nenhum critério do perfil configurado correspondeu automaticamente."}
                </p>
              </div>
              <div>
                <p className="font-semibold text-ink">Conteúdo comum com seus assuntos</p>
                <p className="mt-1 text-muted">
                  {row.commonSubjects.length > 0
                    ? row.commonSubjects.join(", ")
                    : "Nenhuma correspondência textual direta com seus assuntos cadastrados."}
                </p>
              </div>
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-2.5">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  Requisitos ainda não conferidos
                </p>
                <ul className="mt-1 grid gap-1 text-[11px] text-muted">
                  {row.unverifiedRequirements.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>
    </details>
  );
}
