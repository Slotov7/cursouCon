import type {
  InterestProfile,
  OnlineContestSummary,
} from "../../shared/desktop/contracts";
import {
  hasConfiguredInterestProfile,
  matchesInterestProfile,
  normalizeSearchText,
} from "./interestProfile";

export type OpportunityComparisonRow = {
  opportunityId: string;
  name: string;
  organization: string | null;
  role: string | null;
  location: string | null;
  education: string | null;
  salaryText: string | null;
  statusEvidence: string;
  profileCriteriaMatched: string[];
  commonSubjects: string[];
  unverifiedRequirements: string[];
};

/**
 * Compara oportunidades online considerando o perfil de interesse e assuntos já estudados,
 * sempre explicitando critérios utilizados e requisitos ainda não conferidos (sem afirmar elegibilidade).
 */
export function compareOpportunities(
  opportunities: OnlineContestSummary[],
  profile: InterestProfile | null,
  studiedSubjectNames: string[],
): OpportunityComparisonRow[] {
  const uniqueSubjects = [...new Set(studiedSubjectNames.map((name) => name.trim()).filter(Boolean))];

  return opportunities.map((opportunity) => {
    const profileMatch =
      profile && hasConfiguredInterestProfile(profile)
        ? matchesInterestProfile(opportunity, profile)
        : { matches: false, reasons: [] };

    const opportunityText = normalizeSearchText(
      [opportunity.name, opportunity.organization, opportunity.role, opportunity.area]
        .filter(Boolean)
        .join(" "),
    );

    const commonSubjects = uniqueSubjects.filter((subjectName) => {
      const normalizedSubject = normalizeSearchText(subjectName);
      if (normalizedSubject.length < 3) return false;
      return opportunityText.includes(normalizedSubject);
    });

    const unverifiedRequirements: string[] = [];
    if (!opportunity.education) {
      unverifiedRequirements.push("Escolaridade/formação não informada na fonte.");
    }
    if (!opportunity.location) {
      unverifiedRequirements.push("Localidade não informada na fonte.");
    }
    if (!opportunity.examDate) {
      unverifiedRequirements.push("Data de prova ainda não confirmada.");
    }
    if (!opportunity.noticeMaterialId) {
      unverifiedRequirements.push("Edital PDF ainda não baixado para conferência dos requisitos específicos.");
    }
    unverifiedRequirements.push("Elegibilidade definitiva depende de conferência direta no edital oficial.");

    return {
      opportunityId: opportunity.id,
      name: opportunity.name,
      organization: opportunity.organization,
      role: opportunity.role,
      location: opportunity.location,
      education: opportunity.education,
      salaryText: opportunity.salaryText,
      statusEvidence: opportunity.statusEvidence,
      profileCriteriaMatched: profileMatch.reasons,
      commonSubjects,
      unverifiedRequirements,
    };
  });
}
