export type NoticeImportDiscipline = {
  name: string;
  officialWeight: number | null;
  topics: string[];
};

export type ParsedNoticeImport = {
  name: string;
  organization: string | null;
  role: string | null;
  board: string | null;
  examDate: string | null;
  examRulesMarkdown: string | null;
  disciplines: NoticeImportDiscipline[];
};

export const NOTICE_AI_PROMPT = `Leia o edital (PDF ou texto) que estou enviando e devolva APENAS um JSON válido (sem comentários e sem texto extra) no formato exato abaixo para eu importar meu plano de estudos:

{
  "name": "Nome do Concurso — Cargo",
  "organization": "Órgão (opcional)",
  "role": "Cargo (opcional)",
  "board": "Banca examinadora (opcional)",
  "examDate": "YYYY-MM-DD ou null",
  "examRulesMarkdown": "Resumo curto das regras da prova: nº de questões, pontuação, mínimos ou critério Cebraspe (opcional)",
  "disciplines": [
    {
      "name": "Nome da Disciplina",
      "officialWeight": 1,
      "topics": [
        "Assunto 1",
        "Assunto 2"
      ]
    }
  ]
}

Regras obrigatórias:
1. Extraia TODAS as disciplinas do conteúdo programático com seus respectivos tópicos/assuntos.
2. Mantenha os nomes limpos, sem numeração redundante no início (ex.: use "Crase" em vez de "1.4.2 Crase").
3. Se o edital não informar peso oficial da disciplina, use null em "officialWeight".
4. Se não houver data da prova definida, use null em "examDate".
5. Retorne somente o JSON válido.`;

export const EXAMPLE_NOTICE_JSON = JSON.stringify(
  {
    name: "TJ-SP — Escrevente Técnico Judiciário",
    organization: "Tribunal de Justiça de São Paulo",
    role: "Escrevente Técnico Judiciário",
    board: "Vunesp",
    examDate: null,
    examRulesMarkdown: "100 questões objetivas de múltipla escolha. Blocos I, II e III com nota mínima por bloco.",
    disciplines: [
      {
        name: "Língua Portuguesa",
        officialWeight: 2,
        topics: [
          "Interpretação de textos",
          "Concordância verbal e nominal",
          "Regência verbal e nominal",
          "Crase",
          "Pontuação",
        ],
      },
      {
        name: "Direito Penal",
        officialWeight: 1,
        topics: [
          "Falsidade de títulos e papéis públicos",
          "Falsidade documental",
          "Crimes praticados por funcionário público contra a Administração",
        ],
      },
      {
        name: "Direito Processual Civil",
        officialWeight: 1,
        topics: [
          "Atos processuais e prazos",
          "Citações e intimações",
          "Recursos",
        ],
      },
    ],
  },
  null,
  2,
);

function readString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return null;
}

function readPositiveNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
    if (typeof value === "string" && value.trim().length > 0) {
      const parsed = Number(value.trim().replace(",", "."));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

function normalizeExamDate(raw: string | null): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const brMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  return null;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

function extractJsonCandidate(raw: string): string {
  const cleaned = stripMarkdownFences(raw);
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return cleaned.slice(firstBrace, lastBrace + 1);
    }
    return cleaned;
  }
}

function extractTopics(rawTopics: unknown): string[] {
  if (!Array.isArray(rawTopics)) return [];
  const seen = new Set<string>();
  const topics: string[] = [];

  for (const item of rawTopics) {
    let name: string | null = null;
    if (typeof item === "string") {
      name = item.trim();
    } else if (item && typeof item === "object") {
      name = readString(item as Record<string, unknown>, [
        "name",
        "nome",
        "title",
        "titulo",
        "título",
        "topic",
        "assunto",
      ]);
    }
    if (!name) continue;
    const normalized = name.slice(0, 160);
    const key = normalized.toLocaleLowerCase("pt-BR");
    if (seen.has(key)) continue;
    seen.add(key);
    topics.push(normalized);
  }

  return topics;
}

export function parseNoticeJson(rawText: string): ParsedNoticeImport {
  if (!rawText.trim()) {
    throw new Error("Cole o JSON do edital para gerar a prévia.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonCandidate(rawText));
  } catch {
    throw new Error("JSON inválido. Verifique se o conteúdo foi copiado completo (incluindo as chaves { }).");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("O JSON precisa ser um objeto com o campo \"disciplines\" (ou \"disciplinas\").");
  }

  const root = parsed as Record<string, unknown>;
  const rawDisciplines =
    root.disciplines ??
    root.disciplinas ??
    root.materias ??
    root["matérias"] ??
    root.subjects;

  if (!Array.isArray(rawDisciplines) || rawDisciplines.length === 0) {
    throw new Error("Nenhuma disciplina encontrada. Inclua uma lista \"disciplines\" (ou \"disciplinas\") no JSON.");
  }

  const seenDisciplines = new Map<string, NoticeImportDiscipline>();
  for (const entry of rawDisciplines) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const name = readString(record, ["name", "nome", "title", "titulo", "título", "discipline", "disciplina"]);
    if (!name) continue;

    const normalizedName = name.slice(0, 140);
    const key = normalizedName.toLocaleLowerCase("pt-BR");
    const officialWeight = readPositiveNumber(record, ["officialWeight", "weight", "peso", "pesoOficial"]);
    const topics = extractTopics(
      record.topics ?? record.topicos ?? record["tópicos"] ?? record.assuntos ?? record.subtopics,
    );

    const existing = seenDisciplines.get(key);
    if (existing) {
      const existingTopicKeys = new Set(existing.topics.map((t) => t.toLocaleLowerCase("pt-BR")));
      for (const topic of topics) {
        const topicKey = topic.toLocaleLowerCase("pt-BR");
        if (!existingTopicKeys.has(topicKey)) {
          existingTopicKeys.add(topicKey);
          existing.topics.push(topic);
        }
      }
      if (existing.officialWeight === null && officialWeight !== null) {
        existing.officialWeight = officialWeight;
      }
    } else {
      seenDisciplines.set(key, {
        name: normalizedName,
        officialWeight,
        topics,
      });
    }
  }

  const disciplines = Array.from(seenDisciplines.values());
  if (disciplines.length === 0) {
    throw new Error("As disciplinas do JSON precisam ter o campo \"name\" (ou \"nome\").");
  }

  const name =
    readString(root, ["name", "nome", "title", "titulo", "título", "concurso"]) ??
    "Edital importado via JSON";
  const organization = readString(root, ["organization", "orgao", "órgão", "category", "categoria"]);
  const role = readString(root, ["role", "cargo"]);
  const board = readString(root, ["board", "banca"]);
  const examDate = normalizeExamDate(readString(root, ["examDate", "dataProva", "data_prova", "exam_date"]));
  const examRulesMarkdown = readString(root, [
    "examRulesMarkdown",
    "examRules",
    "regras",
    "regrasProva",
    "regras_prova",
  ]);

  return {
    name: name.slice(0, 140),
    organization: organization ? organization.slice(0, 120) : null,
    role: role ? role.slice(0, 120) : null,
    board: board ? board.slice(0, 120) : null,
    examDate,
    examRulesMarkdown,
    disciplines,
  };
}
