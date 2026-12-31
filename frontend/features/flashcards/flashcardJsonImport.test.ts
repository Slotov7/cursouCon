import { describe, expect, it } from "vitest";
import { EXAMPLE_FLASHCARDS_JSON, parseFlashcardsJson } from "./flashcardJsonImport";

describe("parseFlashcardsJson", () => {
  it("parses the built-in example JSON", () => {
    const result = parseFlashcardsJson(EXAMPLE_FLASHCARDS_JSON);
    expect(result.cards).toHaveLength(3);
    expect(result.skippedCount).toBe(0);
    expect(result.cards[0].subjectName).toBe("Direito Administrativo");
  });

  it("supports array root wrapped in markdown fences and Portuguese keys with deduplication", () => {
    const aiText = `Seguem seus cartões:
\`\`\`json
[
  { "frente": "O que é ato vinculado?", "verso": "Ato sem margem de discricionariedade.", "disciplina": "Direito Administrativo" },
  { "pergunta": "O que é ato vinculado?", "resposta": "Ato sem margem de discricionariedade." },
  { "frente": "Incompleto sem verso" },
  { "pergunta": "Prazo da prescrição quinquenal?", "resposta": "5 anos.", "assunto": "Tributário" }
]
\`\`\``;

    const result = parseFlashcardsJson(aiText);
    expect(result.cards).toHaveLength(2);
    expect(result.skippedCount).toBe(2);
    expect(result.cards[0]).toEqual({
      front: "O que é ato vinculado?",
      back: "Ato sem margem de discricionariedade.",
      subjectName: "Direito Administrativo",
    });
    expect(result.cards[1].subjectName).toBe("Tributário");
  });

  it("throws clear error on invalid or empty JSON", () => {
    expect(() => parseFlashcardsJson("{ ruim")).toThrow(/JSON inválido/i);
    expect(() => parseFlashcardsJson(JSON.stringify({ cards: [] }))).toThrow(/Nenhum cartão encontrado/i);
  });
});
