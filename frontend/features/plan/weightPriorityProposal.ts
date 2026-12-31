import type { SubjectSummary } from "../../shared/desktop/contracts";

export type WeightPriorityChange = { subjectId: string; name: string; weight: number; previous: number; suggested: number };

export function weightPriorityProposal(subjects: SubjectSummary[], priorities: Readonly<Record<string, number>>): WeightPriorityChange[] {
  const weighted = subjects.filter((subject) => subject.examWeight !== null);
  if (weighted.length === 0) return [];
  const highestWeight = Math.max(...weighted.map((subject) => subject.examWeight ?? 0));
  return weighted.filter((subject) => subject.examWeight === highestWeight)
    .map((subject) => ({ subjectId: subject.id, name: subject.name, weight: highestWeight, previous: priorities[subject.id] ?? subject.priority, suggested: 1 }))
    .filter((change) => change.previous !== change.suggested);
}
