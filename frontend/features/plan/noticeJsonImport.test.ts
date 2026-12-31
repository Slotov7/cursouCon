import { describe, expect, it } from "vitest";
import { EXAMPLE_NOTICE_JSON, parseNoticeJson } from "./noticeJsonImport";

describe("parseNoticeJson", () => {
  it("parses the built-in example JSON with metadata, weights and topics", () => {
    const parsed = parseNoticeJson(EXAMPLE_NOTICE_JSON);

    expect(parsed.name).toBe("TJ-SP — Escrevente Técnico Judiciário");
    expect(parsed.board).toBe("Vunesp");
    expect(parsed.disciplines).toHaveLength(3);
    expect(parsed.disciplines[0]).toEqual({
      name: "Língua Portuguesa",
      officialWeight: 2,
      topics: [
        "Interpretação de textos",
        "Concordância verbal e nominal",
        "Regência verbal e nominal",
        "Crase",
        "Pontuação",
      ],
    });
  });

  it("extracts JSON wrapped in markdown fences and supports Portuguese keys and BR date", () => {
    const aiResponse = `Aqui está o edital estruturado:
\`\`\`json
{
  "nome": "SEFAZ-MG — Auditor Fiscal",
  "orgao": "Secretaria de Fazenda",
  "cargo": "Auditor Fiscal",
  "banca": "FGV",
  "dataProva": "20/08/2027",
  "regras": "Mínimo de 60% em cada prova.",
  "disciplinas": [
    {
      "nome": "Direito Tributário",
      "peso": "2,5",
      "assuntos": ["CTN", "ICMS", "CTN"]
    },
    {
      "nome": "Direito Tributário",
      "assuntos": [{ "titulo": "Obrigação Tributária" }]
    }
  ]
}
\`\`\``;

    const parsed = parseNoticeJson(aiResponse);

    expect(parsed.name).toBe("SEFAZ-MG — Auditor Fiscal");
    expect(parsed.organization).toBe("Secretaria de Fazenda");
    expect(parsed.board).toBe("FGV");
    expect(parsed.examDate).toBe("2027-08-20");
    expect(parsed.examRulesMarkdown).toBe("Mínimo de 60% em cada prova.");
    expect(parsed.disciplines).toHaveLength(1);
    expect(parsed.disciplines[0]).toEqual({
      name: "Direito Tributário",
      officialWeight: 2.5,
      topics: ["CTN", "ICMS", "Obrigação Tributária"],
    });
  });

  it("rejects invalid JSON or JSON without disciplines", () => {
    expect(() => parseNoticeJson("{ inválido")).toThrow(/JSON inválido/i);
    expect(() => parseNoticeJson(JSON.stringify({ name: "Sem matérias", disciplines: [] }))).toThrow(
      /Nenhuma disciplina encontrada/i,
    );
  });
});
