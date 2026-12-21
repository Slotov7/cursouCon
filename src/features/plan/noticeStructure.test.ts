import { describe, expect, it } from "vitest";
import { extractNoticeDraft } from "./noticeStructure";

describe("extractNoticeDraft (RF-017)", () => {
  it("extracts disciplines and semicolon-separated topics from notice text", () => {
    const draft = extractNoticeDraft(`
      CONHECIMENTOS ESPECÍFICOS
      BANCO DE DADOS
      1. Modelagem relacional; Normalização; Linguagem SQL.
      SEGURANÇA DA INFORMAÇÃO
      1.1 Criptografia; Gestão de riscos; ISO 27001
    `);

    expect(draft).toHaveLength(2);
    expect(draft[0].name).toBe("BANCO DE DADOS");
    expect(draft[0].topics.map((topic) => topic.name)).toEqual([
      "Modelagem relacional",
      "Normalização",
      "Linguagem SQL",
    ]);
    expect(draft[1].name).toBe("SEGURANÇA DA INFORMAÇÃO");
    expect(draft[1].topics.map((topic) => topic.name)).toEqual([
      "Criptografia",
      "Gestão de riscos",
      "ISO 27001",
    ]);
  });

  it("extracts inline colon disciplines and deduplicates repeated topics", () => {
    const draft = extractNoticeDraft(`
      Redes de Computadores: TCP/IP; DNS; TCP/IP
      1. Engenharia de Software
      - Requisitos
      - Testes unitários
    `);

    expect(draft).toHaveLength(2);
    expect(draft[0].name).toBe("Redes de Computadores");
    expect(draft[0].topics.map((topic) => topic.name)).toEqual(["TCP/IP", "DNS"]);
    expect(draft[1].name).toBe("Engenharia de Software");
    expect(draft[1].topics.map((topic) => topic.name)).toEqual([
      "Requisitos",
      "Testes unitários",
    ]);
  });

  it("returns empty array for empty input", () => {
    expect(extractNoticeDraft("   \n  ")).toEqual([]);
  });
});
