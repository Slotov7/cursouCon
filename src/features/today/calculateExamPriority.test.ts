import { describe, expect, it } from "vitest";
import type { DailyPlan, PreparationSummary, StudyPlanningSummary, SubjectSummary } from "../../shared/desktop/contracts";
import { examPriority } from "./calculateExamPriority";

const preparation: PreparationSummary = { id: "p", name: "Prova", organization: null, role: null, board: null, examDate: "2032-01-31", isPrimary: true, referenceMaterialId: null, referenceDocumentStatus: "reference", examRulesMarkdown: null };
const subject = (id: string, examWeight: number | null, position: number): SubjectSummary => ({ id, preparationId: "p", parentId: null, name: id, position, priority: 1, studyStatus: "not_started", examWeight });
const planning: StudyPlanningSummary = { preparationId: "p", availability: [{ weekday: 4, availableMinutes: 90, isRest: false }], subjectPriorities: [], weeklyAvailableMinutes: 90, weeklyStudyMinutes: 90, reviewReservePercent: 0, cyclePosition: 0, cycleStep: 0, cycleSlots: [], warning: null, updatedAt: "2032-01-01" };
const day: DailyPlan = { date: "2032-01-01", tasks: [{ id: "t", preparationId: "p", subjectId: "a", subjectName: "a", materialId: null, materialName: null, title: "Estudo", objective: null, plannedMinutes: 60, scheduledFor: "2032-01-01", status: "pending" }], activeSession: null, activeTask: null, reviews: [], cycleSuggestion: null };

describe("examPriority", () => {
  it("considera prazo, peso e tempo planejado sem alterar os dados", () => {
    const result = examPriority(day.date, preparation, [subject("a", 2, 0), subject("b", 3, 1)], planning, day);
    expect(result?.subject.id).toBe("b");
    expect(result?.daysRemaining).toBe(30);
    expect(result?.availableMinutes).toBe(30);
    expect(day.tasks[0].plannedMinutes).toBe(60);
  });
  it("não recomenda sem peso ou fora dos próximos 30 dias", () => {
    expect(examPriority("2031-12-31", preparation, [subject("a", 2, 0)], planning, day)).toBeNull();
    expect(examPriority("2032-02-01", preparation, [subject("a", 2, 0)], planning, day)).toBeNull();
    expect(examPriority(day.date, preparation, [subject("a", null, 0)], planning, day)).toBeNull();
  });
  it("não inventa disponibilidade antes do planejamento ser salvo", () => {
    expect(examPriority(day.date, preparation, [subject("a", 2, 0)], { ...planning, updatedAt: null }, day)?.availableMinutes).toBeNull();
  });
});
