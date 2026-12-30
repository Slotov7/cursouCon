import { describe, expect, it } from "vitest";
import { buildAiExtractionPrompt, EXAMPLE_QUESTIONS_JSON } from "./jsonImportPrompt";

describe("jsonImportPrompt", () => {
  it("provides a valid example JSON with gabarito on every question", () => {
    const parsed = JSON.parse(EXAMPLE_QUESTIONS_JSON) as {
      banca: string;
      ano: number;
      questoes: Array<{ tipo: string; assunto: string; gabarito?: string }>;
    };
    expect(parsed.banca).toBe("FGV");
    expect(parsed.questoes.length).toBeGreaterThanOrEqual(2);
    expect(parsed.questoes.some((q) => q.tipo === "multipla_escolha")).toBe(true);
    expect(parsed.questoes.some((q) => q.tipo === "certo_errado")).toBe(true);
    for (const q of parsed.questoes) {
      expect(q.gabarito && q.gabarito.trim().length > 0).toBe(true);
      expect(q.assunto && q.assunto.trim().length > 0).toBe(true);
    }
  });

  it("includes active workspace subjects in the AI prompt when provided", () => {
    const prompt = buildAiExtractionPrompt([
      "Direito Constitucional",
      "Língua Portuguesa",
      "Direito Constitucional",
    ]);
    expect(prompt).toContain("- Direito Constitucional");
    expect(prompt).toContain("- Língua Portuguesa");
    expect(prompt).toContain("gabarito");
  });
});
