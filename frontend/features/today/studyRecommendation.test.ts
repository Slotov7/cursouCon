import { describe, expect, it } from "vitest";
import type { SubjectQuestionPerformance } from "../../shared/desktop/contracts";
import { recommendQuestionSubject } from "./recommendQuestionSubject";

function subject(id: string, correct: number, total: number): SubjectQuestionPerformance {
  return { subjectId: id, subjectName: id, firstAttemptGraded: total, firstAttemptCorrect: correct, firstCorrectUncertain: 0, repeatGraded: 0, repeatCorrect: 0 };
}

describe("recommendQuestionSubject", () => {
  it("ignora amostras pequenas, outras preparações e taxas a partir de 70%", () => {
    const data = [subject("small", 0, 9), subject("other", 0, 20), subject("limit", 7, 10)];
    expect(recommendQuestionSubject(data, new Set(["small", "limit"]))).toBeNull();
  });
  it("prioriza a menor taxa e usa amostra maior para desempate", () => {
    const data = [subject("a", 3, 10), subject("b", 6, 20), subject("c", 4, 10)];
    expect(recommendQuestionSubject(data, new Set(["a", "b", "c"]))?.subjectId).toBe("b");
  });
});
