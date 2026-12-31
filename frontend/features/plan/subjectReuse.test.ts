import { describe, expect, it } from "vitest";
import { parseReuseSubjectResult } from "../../shared/desktop/contracts";

describe("reuse subject contract (RF-016)", () => {
  it("parses reused subject payload with linked counts and independent study status", () => {
    const result = parseReuseSubjectResult({
      subject: {
        id: "sub-new",
        preparationId: "prep-2",
        parentId: null,
        name: "Banco de Dados",
        position: 0,
        priority: 3,
        studyStatus: "not_started",
        examWeight: null,
      },
      linkedQuestionCount: 14,
      linkedMaterialCount: 3,
    });

    expect(result.subject.preparationId).toBe("prep-2");
    expect(result.subject.studyStatus).toBe("not_started");
    expect(result.linkedQuestionCount).toBe(14);
    expect(result.linkedMaterialCount).toBe(3);
  });

  it("rejects negative linked counts", () => {
    expect(() =>
      parseReuseSubjectResult({
        subject: {
          id: "sub-new",
          preparationId: "prep-2",
          parentId: null,
          name: "Banco de Dados",
          position: 0,
          priority: 3,
          studyStatus: "not_started",
          examWeight: null,
        },
        linkedQuestionCount: -1,
        linkedMaterialCount: 0,
      }),
    ).toThrow(/reaproveitamento inválido/i);
  });
});
