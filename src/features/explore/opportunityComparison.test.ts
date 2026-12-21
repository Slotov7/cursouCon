import { describe, expect, it } from "vitest";
import type {
  InterestProfile,
  OnlineContestSummary,
} from "../../shared/desktop/contracts";
import { compareOpportunities } from "./opportunityComparison";

function makeOnlineContest(overrides: Partial<OnlineContestSummary> = {}): OnlineContestSummary {
  return {
    id: "opp-1",
    sourceName: "Ache Concursos",
    sourceKey: "opp-1",
    sourceUrl: "https://example.com/opp-1",
    name: "Concurso Banco de Dados e TI",
    organization: "Órgão Federal",
    role: "Analista de Segurança da Informação",
    board: "Cebraspe",
    area: "TI",
    location: "DF",
    education: "Ensino Superior",
    salaryText: "R$ 12.000",
    salaryMax: 12000,
    vacanciesText: "10 vagas",
    vacancies: 10,
    status: "notice_published",
    statusEvidence: "Edital publicado",
    registrationStartsOn: null,
    registrationEndsOn: null,
    feeDeadline: null,
    examDate: null,
    sourceCheckedAt: "2026-12-20T18:00:00Z",
    isFavorite: false,
    noticeMaterialId: null,
    hasChanges: false,
    createdAt: "2026-12-20T18:00:00Z",
    updatedAt: "2026-12-20T18:00:00Z",
    ...overrides,
  };
}

describe("compareOpportunities (RF-084)", () => {
  it("shows matched profile criteria, common subjects, and unverified requirements without claiming eligibility", () => {
    const profile: InterestProfile = {
      areas: ["TI"],
      itSpecialties: ["security"],
      education: "Superior",
      preferredLocations: ["DF"],
      updatedAt: "2026-12-20T18:00:00Z",
    };

    const rows = compareOpportunities(
      [
        makeOnlineContest({ id: "opp-1" }),
        makeOnlineContest({
          id: "opp-2",
          name: "Concurso Administrativo",
          role: "Técnico Administrativo",
          area: "Administrativa",
          education: null,
          location: null,
        }),
      ],
      profile,
      ["Banco de Dados", "Segurança da Informação", "Direito Penal"],
    );

    expect(rows[0].profileCriteriaMatched).toContain("TI · Segurança");
    expect(rows[0].commonSubjects).toEqual(["Banco de Dados", "Segurança da Informação"]);
    expect(rows[0].unverifiedRequirements.some((item) => item.includes("edital oficial"))).toBe(true);

    expect(rows[1].profileCriteriaMatched).toEqual([]);
    expect(rows[1].unverifiedRequirements.some((item) => item.includes("Escolaridade"))).toBe(true);
    expect(rows[1].unverifiedRequirements.some((item) => item.includes("Localidade"))).toBe(true);
  });
});
