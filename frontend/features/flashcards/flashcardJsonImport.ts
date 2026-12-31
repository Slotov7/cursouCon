export type ParsedFlashcardDraft = {
  front: string;
  back: string;
  subjectName: string | null;
};

export type FlashcardJsonParseResult = {
  cards: ParsedFlashcardDraft[];
  skippedCount: number;
};

export function buildFlashcardsAiPrompt(subjectNames: string[]): string {
  const sampleSubjects = subjectNames.slice(0, 25);
  const subjectsHint =
    sampleSubjects.length > 0
      ? `\nDisciplinas/assuntos do meu plano (use exatamente um destes nomes em "subject" quando corresponder):\n- ${sampleSubjects.join("\n- ")}\n`
      : "";

  return `Leia o conteúdo (PDF, resumo, lei seca ou anotações) que estou enviando e gere flashcards de alta retenção para concurso público.

Devolva APENAS um JSON válido (sem comentários e sem texto extra) no formato exato abaixo:

{
  "cards": [
    {
      "front": "Pergunta objetiva e direta (frente do cartão)",
      "back": "Resposta curta, clara e memorizável (verso do cartão)",
      "subject": "Nome da disciplina ou assunto (opcional)"
    }
  ]
}
${subjectsHint}
Regras obrigatórias:
1. Cada cartão deve cobrar 1 conceito, prazo, exceção, súmula ou regra específica (evite blocos enormes de texto).
2. Priorize pegadinhas de banca, exceções legais e conceitos que caem em prova.
3. Mantenha "front" e "back" objetivos e fáceis de revisar em poucos segundos.
4. Retorne somente o JSON válido.`;
}

export const EXAMPLE_FLASHCARDS_JSON = JSON.stringify(
  {
    cards: [
      {
        front: "Quais são os 5 princípios expressos da Administração Pública no art. 37 da CF/88?",
        back: "LIMPE: Legalidade, Impessoalidade, Moralidade, Publicidade e Eficiência.",
        subject: "Direito Administrativo",
      },
      {
        front: "Quando ocorre crase facultativa antes de pronomes possessivos femininos?",
        back: "Antes de pronomes possessivos femininos no singular (ex.: 'Refiro-me à minha irmã' ou 'a minha irmã').",
        subject: "Língua Portuguesa",
      },
      {
        front: "Qual o prazo geral de decadência para a Administração anular atos favoráveis ao administrado (Lei 9.784/99)?",
        back: "5 anos, contados da data em que foram praticados, salvo comprovada má-fé.",
        subject: "Direito Administrativo",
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
    const firstBracket = cleaned.indexOf("[");
    const firstBrace = cleaned.indexOf("{");
    const startIsArray =
      firstBracket >= 0 && (firstBrace < 0 || firstBracket < firstBrace);
    if (startIsArray) {
      const lastBracket = cleaned.lastIndexOf("]");
      if (lastBracket > firstBracket) {
        return cleaned.slice(firstBracket, lastBracket + 1);
      }
    } else if (firstBrace >= 0) {
      const lastBrace = cleaned.lastIndexOf("}");
      if (lastBrace > firstBrace) {
        return cleaned.slice(firstBrace, lastBrace + 1);
      }
    }
    return cleaned;
  }
}

export function parseFlashcardsJson(rawText: string): FlashcardJsonParseResult {
  if (!rawText.trim()) {
    throw new Error("Cole o JSON dos flashcards para gerar a prévia.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonCandidate(rawText));
  } catch {
    throw new Error("JSON inválido. Verifique se o conteúdo foi copiado completo.");
  }

  let rawItems: unknown;
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (parsed && typeof parsed === "object") {
    const root = parsed as Record<string, unknown>;
    rawItems =
      root.cards ??
      root.flashcards ??
      root.cartoes ??
      root["cartões"] ??
      root.items;
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error(
      'Nenhum cartão encontrado. Envie uma lista de objetos ou um objeto com o campo "cards" (ou "flashcards").',
    );
  }

  const seen = new Set<string>();
  const cards: ParsedFlashcardDraft[] = [];
  let skippedCount = 0;

  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") {
      skippedCount += 1;
      continue;
    }
    const record = entry as Record<string, unknown>;
    const front = readString(record, ["front", "frente", "question", "pergunta", "q"]);
    const back = readString(record, ["back", "verso", "answer", "resposta", "a"]);
    if (!front || !back) {
      skippedCount += 1;
      continue;
    }
    const normalizedFront = front.slice(0, 5000);
    const normalizedBack = back.slice(0, 10000);
    const key = `${normalizedFront.toLocaleLowerCase("pt-BR")}:::${normalizedBack.toLocaleLowerCase("pt-BR")}`;
    if (seen.has(key)) {
      skippedCount += 1;
      continue;
    }
    seen.add(key);

    const subjectName = readString(record, [
      "subject",
      "subjectName",
      "assunto",
      "disciplina",
      "materia",
      "matéria",
      "topic",
    ]);

    cards.push({
      front: normalizedFront,
      back: normalizedBack,
      subjectName,
    });

    if (cards.length >= 300) break;
  }

  if (cards.length === 0) {
    throw new Error('Os cartões precisam ter os campos "front" (frente) e "back" (verso) preenchidos.');
  }

  return { cards, skippedCount };
}
