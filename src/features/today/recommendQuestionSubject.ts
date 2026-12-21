import type { SubjectQuestionPerformance } from "../../shared/desktop/contracts";

// Uma amostra mínima evita sugerir mudanças com base em poucas questões.
export function recommendQuestionSubject(
  subjects: SubjectQuestionPerformance[],
  eligibleSubjectIds: ReadonlySet<string>,
): SubjectQuestionPerformance | null {
  const eligible = subjects.filter((subject) =>
    eligibleSubjectIds.has(subject.subjectId) &&
    subject.firstAttemptGraded >= 10 &&
    subject.firstAttemptCorrect * 10 < subject.firstAttemptGraded * 7,
  );
  eligible.sort((left, right) =>
    left.firstAttemptCorrect / left.firstAttemptGraded - right.firstAttemptCorrect / right.firstAttemptGraded ||
    right.firstAttemptGraded - left.firstAttemptGraded ||
    left.subjectId.localeCompare(right.subjectId),
  );
  return eligible[0] ?? null;
}
