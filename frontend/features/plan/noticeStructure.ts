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
  "CONHECIMENTOS BASICOS",
  "CONHECIMENTOS ESPECIFICOS",
  "CONHECIMENTOS GERAIS",
  "ANEXO",
  "ANEXO I",
  "ANEXO II",
  "EDITAL",
]);

function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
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

function isLikelyDisciplineHeading(line: string): boolean {
  if (line.length < 3 || line.length > 90) return false;
  if (/^\d+\.\d+/.test(line)) return false;
  if (/^[-•*]\s+/.test(line)) return false;

  const withoutPrefix = line.replace(/^(?:[IVXLC]+|\d+)\s*[-.):]\s+/i, "").trim();
  if (!withoutPrefix) return false;

  // Cabeçalho em caixa alta sem ponto final de frase longa
  const letters = withoutPrefix.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
  if (letters.length >= 4 && letters === letters.toUpperCase() && !withoutPrefix.includes(";")) {
    return true;
  }

  // Cabeçalho explícito terminado em ":" (ex.: "Direito Administrativo:")
  if (withoutPrefix.endsWith(":") && withoutPrefix.length <= 70 && !withoutPrefix.includes(";")) {
    return true;
  }

  // Linha numerada simples como "1. Língua Portuguesa" (sem subnumeração e sem ;)
  if (/^(?:[IVXLC]+|\d+)\s*[-.)]\s+[A-ZÀ-Ý]/.test(line) && !line.includes(";") && line.length <= 75) {
    return true;
  }

  return false;
}

function splitTopicsFromLine(line: string): string[] {
  const cleanedLine = line
    .replace(/^(?:\d+(?:\.\d+)+|[a-z]\)|[-•*])\s+/i, "")
    .trim();
  if (!cleanedLine) return [];

  // Padrão comum de editais: tópicos separados por ";" na mesma linha
  const parts = cleanedLine.includes(";")
    ? cleanedLine.split(";")
    : [cleanedLine];

  return parts
    .map((part) => cleanName(part.replace(/^\d+(?:\.\d+)*\s*[-.)]?\s+/, "")))
    .filter((item) => item.length >= 2);
}

/**
 * Extrai um rascunho editável de disciplinas e assuntos a partir de texto de edital.
 * Esta função é pura e nunca altera o plano de estudos automaticamente.
 */
export function extractNoticeDraft(rawText: string): NoticeDisciplineDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const disciplines: NoticeDisciplineDraft[] = [];
  const disciplineMap = new Map<string, NoticeDisciplineDraft>();
  let current: NoticeDisciplineDraft | null = null;
  let topicCounter = 0;

  const ensureDiscipline = (rawName: string): NoticeDisciplineDraft | null => {
    const cleaned = cleanName(rawName.replace(/^(?:[IVXLC]+|\d+)\s*[-.):]\s+/i, ""));
    if (cleaned.length < 2) return null;
    const key = normalizeKey(cleaned);
    if (IGNORED_HEADINGS.has(key)) return null;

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
        for (const topicName of splitTopicsFromLine(inlineColon[2])) {
          appendUniqueTopic(current, topicName, () => `topic-${++topicCounter}`);
        }
        continue;
      }
    }

    if (isLikelyDisciplineHeading(line)) {
      const heading = ensureDiscipline(line);
      if (heading) {
        current = heading;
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
