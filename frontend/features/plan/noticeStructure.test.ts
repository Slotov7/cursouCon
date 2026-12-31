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

  it("isolates CONTEÚDO PROGRAMÁTICO from full Cebraspe/FGV PDF text and splits inline numbered topics", () => {
    const draft = extractNoticeDraft(`
      EDITAL Nº 1/2026
      1. DISPOSIÇÕES PRELIMINARES
      1.1 O concurso público será regido por este edital.
      2. DAS INSCRIÇÕES
      2.1 As inscrições serão realizadas somente pela internet.
      Página 12 de 40
      ANEXO II — CONTEÚDO PROGRAMÁTICO
      CONHECIMENTOS BÁSICOS
      LÍNGUA PORTUGUESA
      1 Compreensão e interpretação de textos de gêneros variados. 2 Reconhecimento de tipos e gêneros textuais. 3 Ortografia oficial.
      DIREITO CONSTITUCIONAL:
      1. Direitos e garantias fundamentais.
      2. Organização do Estado.
      ANEXO III — CRONOGRAMA PREVISTO
      Publicação do edital 10/01/2026
    `);

    expect(draft.map((d) => d.name)).toEqual(["LÍNGUA PORTUGUESA", "DIREITO CONSTITUCIONAL"]);
    expect(draft[0].topics.map((t) => t.name)).toEqual([
      "Compreensão e interpretação de textos de gêneros variados",
      "Reconhecimento de tipos e gêneros textuais",
      "Ortografia oficial",
    ]);
    expect(draft[1].topics.map((t) => t.name)).toEqual([
      "Direitos e garantias fundamentais",
      "Organização do Estado",
    ]);
  });
});
