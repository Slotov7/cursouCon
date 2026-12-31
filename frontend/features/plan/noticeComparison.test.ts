import { describe, expect, it } from "vitest";
import { compareNoticeStructures } from "./noticeComparison";

describe("compareNoticeStructures (RF-018)", () => {
  it("detects exact matches, suggested correspondences, additions, and removals", () => {
    const result = compareNoticeStructures(
      [
        { id: "p1", name: "Banco de Dados" },
        { id: "p2", name: "Segurança da Informação e Redes" },
        { id: "p3", name: "Direito Tributário" },
      ],
      [
        { id: "n1", name: "Banco de dados" },
        { id: "n2", name: "Segurança da Informação" },
        { id: "n3", name: "Engenharia de Software" },
      ],
    );

    expect(result.correspondences).toHaveLength(2);
    expect(result.correspondences[0]).toMatchObject({
      kind: "exact",
      previous: { id: "p1" },
      next: { id: "n1" },
    });
    expect(result.correspondences[1]).toMatchObject({
      kind: "suggested",
      previous: { id: "p2" },
      next: { id: "n2" },
    });
    expect(result.added.map((item) => item.name)).toEqual(["Engenharia de Software"]);
    expect(result.removed.map((item) => item.name)).toEqual(["Direito Tributário"]);
  });
});
