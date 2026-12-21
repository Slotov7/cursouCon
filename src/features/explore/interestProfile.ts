import type {
  InterestProfile,
  ItSpecialty,
  OnlineContestSummary,
} from "../../shared/desktop/contracts";

export const COMMON_CONTEST_AREAS = [
  "TI",
  "Administrativa",
  "Controle",
  "Fiscal",
  "Tribunais",
  "Policial",
  "Bancária",
  "Saúde",
  "Educação",
] as const;

export const IT_SPECIALTY_OPTIONS: ReadonlyArray<{
  value: ItSpecialty;
  label: string;
  keywords: readonly string[];
}> = [
  {
    value: "development",
    label: "Desenvolvimento",
    keywords: ["desenvolvimento", "desenvolvedor", "software", "sistemas", "programacao", "programador", "engenharia de software", "fullstack", "backend", "frontend"],
  },
  {
    value: "data",
    label: "Dados",
    keywords: ["dados", "banco de dados", "dba", "bi", "business intelligence", "analytics", "ciencia de dados", "engenharia de dados", "machine learning"],
  },
  {
    value: "security",
    label: "Segurança",
    keywords: ["seguranca", "seguranca da informacao", "ciberseguranca", "cyber", "infosec", "defesa cibernetica"],
  },
  {
    value: "networks",
    label: "Redes",
    keywords: ["redes", "rede de computadores", "telecomunicacoes", "telecom", "conectividade"],
  },
  {
    value: "infrastructure",
    label: "Infraestrutura",
    keywords: ["infraestrutura", "devops", "nuvem", "cloud", "servidores", "datacenter", "sistemas operacionais"],
  },
  {
    value: "support",
    label: "Suporte",
    keywords: ["suporte", "atendimento", "helpdesk", "service desk", "tecnico em informatica", "tecnico de ti"],
  },
  {
    value: "governance",
    label: "Governança",
    keywords: ["governanca", "gestao de ti", "cobit", "itil", "contratacoes de ti", "auditoria de ti", "arquitetura corporativa"],
  },
];

const IT_AREA_KEYWORDS = [
  "ti",
  "tecnologia da informacao",
  "informatica",
  "computacao",
  "sistemas",
  "analista de ti",
];

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesKeyword(normalizedText: string, keyword: string): boolean {
  if (keyword.length <= 3) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalizedText);
  }
  return normalizedText.includes(keyword);
}

export function parseCommaSeparatedList(raw: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase("pt-BR");
    if (!seen.has(key)) {
      seen.add(key);
      items.push(trimmed);
    }
  }
  return items;
}

export function hasConfiguredInterestProfile(profile: InterestProfile | null): boolean {
  if (!profile) return false;
  return (
    profile.areas.length > 0 ||
    profile.itSpecialties.length > 0 ||
    profile.education !== null ||
    profile.preferredLocations.length > 0
  );
}

export function getItSpecialtyLabel(specialty: ItSpecialty): string {
  return IT_SPECIALTY_OPTIONS.find((option) => option.value === specialty)?.label ?? specialty;
}

export type InterestMatchResult = {
  matches: boolean;
  reasons: string[];
};

/**
 * Avalia se uma oportunidade online corresponde ao perfil de interesse cadastrado.
 * Mantém a regra de não inventar dados: se o perfil exigir local ou formação e a
 * oportunidade não informar esse campo, ela não passa no critério correspondente.
 */
export function matchesInterestProfile(
  opportunity: Pick<OnlineContestSummary, "name" | "organization" | "role" | "area" | "location" | "education">,
  profile: InterestProfile,
): InterestMatchResult {
  if (!hasConfiguredInterestProfile(profile)) {
    return { matches: true, reasons: [] };
  }

  const reasons: string[] = [];
  const searchableText = normalizeSearchText(
    [opportunity.name, opportunity.organization, opportunity.role, opportunity.area]
      .filter(Boolean)
      .join(" "),
  );

  const hasAreaOrSpecialtyPreference =
    profile.areas.length > 0 || profile.itSpecialties.length > 0;

  if (hasAreaOrSpecialtyPreference) {
    const matchedArea = profile.areas.find((area) => {
      const normalizedArea = normalizeSearchText(area);
      if (normalizedArea === "ti") {
        return IT_AREA_KEYWORDS.some((keyword) => matchesKeyword(searchableText, keyword));
      }
      return matchesKeyword(searchableText, normalizedArea);
    });

    const matchedSpecialty = profile.itSpecialties.find((specialty) => {
      const option = IT_SPECIALTY_OPTIONS.find((item) => item.value === specialty);
      return option?.keywords.some((keyword) => matchesKeyword(searchableText, keyword)) ?? false;
    });

    if (!matchedArea && !matchedSpecialty) {
      return { matches: false, reasons: [] };
    }
    if (matchedArea) {
      reasons.push(`Área: ${matchedArea}`);
    }
    if (matchedSpecialty) {
      reasons.push(`TI · ${getItSpecialtyLabel(matchedSpecialty)}`);
    }
  }

  if (profile.preferredLocations.length > 0) {
    if (!opportunity.location) {
      return { matches: false, reasons: [] };
    }
    const normalizedLocation = normalizeSearchText(opportunity.location);
    const matchedLocation = profile.preferredLocations.find((location) =>
      normalizedLocation.includes(normalizeSearchText(location)),
    );
    if (!matchedLocation) {
      return { matches: false, reasons: [] };
    }
    reasons.push(`Local: ${matchedLocation}`);
  }

  if (profile.education) {
    if (!opportunity.education) {
      return { matches: false, reasons: [] };
    }
    const normalizedEducation = normalizeSearchText(opportunity.education);
    if (!normalizedEducation.includes(normalizeSearchText(profile.education))) {
      return { matches: false, reasons: [] };
    }
    reasons.push(`Formação: ${profile.education}`);
  }

  return { matches: true, reasons };
}
