import { describe, expect, it } from "vitest";
import {
  parseInterestProfile,
  type InterestProfile,
  type OnlineContestSummary,
} from "../../shared/desktop/contracts";
import {
  hasConfiguredInterestProfile,
  IT_SPECIALTY_OPTIONS,
  matchesInterestProfile,
  parseCommaSeparatedList,
} from "./interestProfile";

function makeOpportunity(
  overrides: Partial<Pick<OnlineContestSummary, "name" | "organization" | "role" | "area" | "location" | "education">> = {},
) {
  return {
    name: "Concurso TRT",
    organization: "TRT",
    role: "Analista Judiciário - Tecnologia da Informação",
    area: "TI",
    location: "DF",
    education: "Ensino Superior",
    ...overrides,
  };
}

describe("interestProfile (RF-075)", () => {
  it("exposes all seven required IT specialties", () => {
    const values = IT_SPECIALTY_OPTIONS.map((option) => option.value);
    expect(values).toEqual([
      "development",
      "data",
      "security",
      "networks",
      "infrastructure",
      "support",
      "governance",
    ]);
  });

  it("matches opportunities by IT specialty, location, and education", () => {
    const profile: InterestProfile = {
      areas: ["TI"],
      itSpecialties: ["security", "governance"],
      education: "Superior",
      preferredLocations: ["DF", "Nacional"],
      updatedAt: "2026-12-20T20:00:00Z",
    };

    const match = matchesInterestProfile(
      makeOpportunity({
        role: "Analista de Segurança da Informação",
        location: "DF",
        education: "Ensino Superior",
      }),
      profile,
    );
    expect(match.matches).toBe(true);
    expect(match.reasons).toContain("TI · Segurança");
    expect(match.reasons).toContain("Local: DF");

    const wrongLocation = matchesInterestProfile(
      makeOpportunity({
        role: "Analista de Segurança da Informação",
        location: "RS",
      }),
      profile,
    );
    expect(wrongLocation.matches).toBe(false);
  });

  it("does not false-match short acronyms like TI or BI inside unrelated Portuguese words", () => {
    const itProfile: InterestProfile = {
      areas: ["TI"],
      itSpecialties: ["data"],
      education: null,
      preferredLocations: [],
      updatedAt: null,
    };

    const administrative = matchesInterestProfile(
      makeOpportunity({
        name: "Concurso Técnico Administrativo e Ambiental",
        organization: "Instituto Legislativo",
        role: "Assistente Executivo",
        area: "Administrativa",
      }),
      itProfile,
    );
    expect(administrative.matches).toBe(false);
  });

  it("excludes opportunities with missing location or education when profile requires them", () => {
    const profile: InterestProfile = {
      areas: ["TI"],
      itSpecialties: [],
      education: "Superior",
      preferredLocations: ["SP"],
      updatedAt: null,
    };

    expect(
      matchesInterestProfile(makeOpportunity({ location: null }), profile).matches,
    ).toBe(false);
    expect(
      matchesInterestProfile(makeOpportunity({ location: "SP", education: null }), profile).matches,
    ).toBe(false);
  });

  it("parses and deduplicates comma-separated lists", () => {
    expect(parseCommaSeparatedList(" DF, sp , df, , Nacional ")).toEqual([
      "DF",
      "sp",
      "Nacional",
    ]);
  });

  it("validates IPC contract via parseInterestProfile", () => {
    const parsed = parseInterestProfile({
      areas: ["TI"],
      itSpecialties: ["development", "data"],
      education: "Superior em TI",
      preferredLocations: ["Nacional"],
      updatedAt: "2026-12-20T20:00:00Z",
    });
    expect(hasConfiguredInterestProfile(parsed)).toBe(true);
    expect(parsed.itSpecialties).toEqual(["development", "data"]);

    expect(() =>
      parseInterestProfile({
        areas: ["TI"],
        itSpecialties: ["invalida"],
        education: null,
        preferredLocations: [],
        updatedAt: null,
      }),
    ).toThrow(/perfil de interesse inválido/i);
  });
});
