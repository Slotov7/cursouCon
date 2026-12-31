import { describe, expect, it } from "vitest";
import type { SubjectSummary } from "../../shared/desktop/contracts";
import { weightPriorityProposal } from "./weightPriorityProposal";

function subject(id: string, weight: number | null, priority = 3): SubjectSummary {
  return { id, preparationId: "p", parentId: null, name: id, position: 0, priority, studyStatus: "not_started", examWeight: weight };
}

describe("weightPriorityProposal", () => {
  it("propõe prioridade máxima apenas aos maiores pesos e mantém empates", () => {
    const result = weightPriorityProposal([subject("a", 4), subject("b", 4, 2), subject("c", 2), subject("d", null)], { a: 5 });
    expect(result.map(({ subjectId, previous, suggested }) => [subjectId, previous, suggested])).toEqual([["a", 5, 1], ["b", 2, 1]]);
  });
  it("não inventa pesos nem propõe alterações para prioridade já máxima", () => {
    expect(weightPriorityProposal([subject("a", null)], {})).toEqual([]);
    expect(weightPriorityProposal([subject("a", 2, 1)], {})).toEqual([]);
  });
});
