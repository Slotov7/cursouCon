export type NoticeTopicDraft = {
  id: string;
  name: string;
  included: boolean;
};

export type NoticeDisciplineDraft = {
  id: string;
  name: string;
  included: boolean;
  topics: NoticeTopicDraft[];
};

const MAX_DISCIPLINES = 40;
const MAX_TOPICS_PER_DISCIPLINE = 60;
const MAX_NAME_LENGTH = 120;

const IGNORED_HEADINGS = new Set([
  "CONTEUDO PROGRAMATICO",
  "OBJETOS DE AVALIACAO",
  "OBJETOS DE AVALIACAO HABILIDADES E CONHECIMENTOS",
  "PROGRAMA DAS PROVAS",
  "CONHECIMENTOS BASICOS",
  "CONHECIMENTOS ESPECIFICOS",
  "CONHECIMENTOS GERAIS",
  "CONHECIMENTOS COMPLEMENTARES",
  "ANEXO",
  "ANEXO I",
  "ANEXO II",
  "ANEXO III",
  "ANEXO IV",
  "EDITAL",
  "DISPOSICOES PRELIMINARES",
  "DISPOSICOES FINAIS",
  "DISPOSICOES GERAIS",
  "DAS DISPOSICOES PRELIMINARES",
  "DAS DISPOSICOES FINAIS",
  "DAS INSCRICOES",
  "DOS REQUISITOS",
  "DAS VAGAS",
  "DA REMUNERACAO",
  "DAS PROVAS",
  "DA PROVA OBJETIVA",
  "DA PROVA DISCURSIVA",
  "DOS RECURSOS",
  "DO CRONOGRAMA",
  "DA HOMOLOGACAO",
  "DO RESULTADO",
  "DA CLASSIFICACAO",
]);

const ADMINISTRATIVE_HEADING_PREFIXES = [
  "DA ",
  "DAS ",
  "DO ",
  "DOS ",
  "DISPOSICOES ",
  "CRONOGRAMA ",
  "MODELO DE ",
  "EDITAL N",
  "ANEXO ",
  "QUADRO DE ",
  "TABELA DE ",
  "CARGO ",
  "CARGOS ",
  "NIVEL SUPERIOR",
  "NIVEL MEDIO",
];

function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanName(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—•*:.;,]+/, "")
    .replace(/[\s.;,:]+$/, "")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

function isNoiseLine(line: string): boolean {
  if (/^(?:p[aá]g(?:ina)?\.?\s*)?\d+(?:\s*(?:de|\/)\s*\d+)?$/i.test(line)) return true;
  if (/^(?:edital\s+n[º°.]|di[aá]rio\s+oficial|poder\s+executivo|minist[eé]rio\s+d)/i.test(line)) {
    return true;
  }
  return false;
}

function isIgnoredOrAdministrativeHeading(rawName: string): boolean {
  const key = normalizeKey(rawName);
  if (!key || key.length < 3) return true;
  if (IGNORED_HEADINGS.has(key)) return true;
  return ADMINISTRATIVE_HEADING_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isolateProgrammaticSection(rawText: string): string {
  const lines = rawText.split(/\r?\n/);

  // Procura a última ocorrência de cabeçalho de Conteúdo Programático / Objetos de Avaliação
  // (evita pegar menção no sumário nas primeiras páginas do edital)
  let startIndex = -1;
  const startPattern =
    /^(?:anexo\s+[ivxlc0-9]+\s*[-–—:.]?\s*)?(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(?:conte[uú]do\s+program[aá]tico|objetos\s+de\s+avalia[cç][aã]o|programa\s+das\s+provas)\b/i;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.length <= 100 && startPattern.test(trimmed)) {
      startIndex = i;
    }
  }

  let sliced = startIndex >= 0 ? lines.slice(startIndex + 1) : lines;

  // Se houver um anexo posterior claramente não programático (cronograma, atestado, requerimento), interrompe
  if (startIndex >= 0) {
    const stopPattern =
      /^(?:anexo\s+[ivxlc0-9]+\s*[-–—:.]?\s*)?(?:cronograma\s+(?:previsto|de\s+execu[cç][aã]o)|modelo\s+de\s+(?:atestado|requerimento|declara[cç][aã]o)|quadro\s+de\s+vagas)\b/i;
    for (let i = 0; i < sliced.length; i += 1) {
      const trimmed = sliced[i].trim();
      if (trimmed.length <= 100 && stopPattern.test(trimmed)) {
        sliced = sliced.slice(0, i);
        break;
      }
    }
  }

  return sliced.join("\n");
}

function isStrongDisciplineHeading(line: string): boolean {
  if (line.length < 3 || line.length > 90) return false;
  if (/^\d+\.\d+/.test(line)) return false;
  if (/^[-•*]\s+/.test(line)) return false;

  const withoutPrefix = line.replace(/^(?:[IVXLC]+|\d+)\s*[-.):]\s+/i, "").trim();
  if (!withoutPrefix) return false;

  // Cabeçalho em caixa alta sem ponto final de frase longa
  const letters = withoutPrefix.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
  if (
    letters.length >= 4 &&
    letters === letters.toUpperCase() &&
    !withoutPrefix.includes(";") &&
    !/[.!?]$/.test(withoutPrefix)
  ) {
    return true;
  }

  // Cabeçalho explícito terminado em ":" (ex.: "Direito Administrativo:")
  if (withoutPrefix.endsWith(":") && withoutPrefix.length <= 70 && !withoutPrefix.includes(";")) {
    return true;
  }

  return false;
}

function isNumberedDisciplineHeading(line: string): boolean {
  if (line.length < 4 || line.length > 75) return false;
  if (/^\d+\.\d+/.test(line)) return false;
  if (line.includes(";") || /[.!?]$/.test(line)) return false;
  return /^(?:[IVXLC]+|\d+)\s*[-.)]\s+[A-ZÀ-Ý]/.test(line);
}

function splitTopicsFromLine(line: string): string[] {
  // Padrão Cebraspe: múltiplos tópicos numerados na mesma linha ("1 Compreensão... 2 Tipologia... 3 Ortografia...")
  const inlineNumbered = line
    .replace(/\s+(?=\d{1,2}(?:\.\d{1,2})?\s+[A-ZÀ-Ý])/g, "\n")
    .split("\n");

  const results: string[] = [];
  for (const segment of inlineNumbered) {
    const cleanedLine = segment
      .replace(/^(?:\d+(?:\.\d+)*(?:\s*[-.)]|\s+)|[a-z]\)\s+|[-•*]\s+)/i, "")
      .trim();
    if (!cleanedLine) continue;

    // Padrão comum de editais: tópicos separados por ";" na mesma linha
    const parts = cleanedLine.includes(";")
      ? cleanedLine.split(";")
      : [cleanedLine];

    for (const part of parts) {
      const cleaned = cleanName(part.replace(/^\d+(?:\.\d+)*\s*[-.)]?\s+/, ""));
      if (cleaned.length >= 2) {
        results.push(cleaned);
      }
    }
  }

  return results;
}

/**
 * Extrai um rascunho editável de disciplinas e assuntos a partir de texto de edital.
 * Localiza automaticamente a seção de Conteúdo Programático em editais completos
 * e nunca altera o plano de estudos antes da confirmação do usuário.
 */
export function extractNoticeDraft(rawText: string): NoticeDisciplineDraft[] {
  const relevantText = isolateProgrammaticSection(rawText);
  const lines = relevantText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0 && !isNoiseLine(line));

  if (lines.length === 0) return [];

  const disciplines: NoticeDisciplineDraft[] = [];
  const disciplineMap = new Map<string, NoticeDisciplineDraft>();
  let current: NoticeDisciplineDraft | null = null;
  let currentIsStrong = false;
  let topicCounter = 0;

  const ensureDiscipline = (rawName: string): NoticeDisciplineDraft | null => {
    const cleaned = cleanName(rawName.replace(/^(?:[IVXLC]+|\d+)\s*[-.):]\s+/i, ""));
    if (cleaned.length < 2) return null;
    if (isIgnoredOrAdministrativeHeading(cleaned)) return null;
    const key = normalizeKey(cleaned);

    const existing = disciplineMap.get(key);
    if (existing) return existing;
    if (disciplines.length >= MAX_DISCIPLINES) return null;

    const created: NoticeDisciplineDraft = {
      id: `disc-${disciplines.length + 1}`,
      name: cleaned,
      included: true,
      topics: [],
    };
    disciplines.push(created);
    disciplineMap.set(key, created);
    return created;
  };

  for (const line of lines) {
    // Formato "DISCIPLINA: tópico 1; tópico 2" na mesma linha
    const inlineColon = line.match(/^([A-Za-zÀ-ÖØ-öø-ÿ0-9\s/()\-]{3,65}):\s+(.+)$/);
    if (inlineColon && !/^\d+\.\d+/.test(line)) {
      const heading = ensureDiscipline(inlineColon[1]);
      if (heading) {
        current = heading;
        currentIsStrong = false;
        for (const topicName of splitTopicsFromLine(inlineColon[2])) {
          appendUniqueTopic(current, topicName, () => `topic-${++topicCounter}`);
        }
        continue;
      }
    }

    if (isStrongDisciplineHeading(line)) {
      const heading = ensureDiscipline(line);
      if (heading) {
        current = heading;
        currentIsStrong = true;
      }
      continue;
    }

    // Só trata linha numerada simples ("1. Engenharia de Software") como disciplina
    // quando não estamos dentro de uma disciplina forte (CAIXA ALTA / com ":") que usa itens numerados como tópicos.
    if (!currentIsStrong && isNumberedDisciplineHeading(line)) {
      const heading = ensureDiscipline(line);
      if (heading) {
        current = heading;
        currentIsStrong = false;
      }
      continue;
    }

    if (!current) {
      current = ensureDiscipline("Conteúdo do edital");
    }
    if (!current) continue;

    for (const topicName of splitTopicsFromLine(line)) {
      appendUniqueTopic(current, topicName, () => `topic-${++topicCounter}`);
    }
  }

  return disciplines;
}

function appendUniqueTopic(
  discipline: NoticeDisciplineDraft,
  topicName: string,
  nextId: () => string,
) {
  if (discipline.topics.length >= MAX_TOPICS_PER_DISCIPLINE) return;
  const key = normalizeKey(topicName);
  if (key === normalizeKey(discipline.name)) return;
  if (discipline.topics.some((item) => normalizeKey(item.name) === key)) return;
  discipline.topics.push({
    id: nextId(),
    name: topicName,
    included: true,
  });
}
