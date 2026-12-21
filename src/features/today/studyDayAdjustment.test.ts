import { describe, expect, it } from "vitest";
import type { StudyTaskSummary } from "../../shared/desktop/contracts";
import { nextCalendarDate, proposeStudyDayAdjustment } from "./studyDayAdjustment";

function task(id: string, plannedMinutes: number, status: StudyTaskSummary["status"] = "pending"): StudyTaskSummary {
  return {
    id,
    preparationId: "preparation-1",
    subjectId: null,
    subjectName: null,
    materialId: null,
    materialName: null,
    title: `Estudo ${id}`,
    objective: null,
    plannedMinutes,
    scheduledFor: "2026-11-22",
    status,
  };
}

describe("proposeStudyDayAdjustment", () => {
  it("keeps the ordered tasks that fit and proposes moving the rest", () => {
    const proposal = proposeStudyDayAdjustment(
      [task("a", 30), task("b", 20), task("c", 25)],
      50,
    );

    expect(proposal?.keptTasks.map((item) => item.id)).toEqual(["a", "b"]);
    expect(proposal?.rescheduledTasks.map((item) => item.id)).toEqual(["c"]);
  });

  it("keeps the first task as a partial study when its planned duration exceeds the budget", () => {
    const proposal = proposeStudyDayAdjustment([task("a", 45), task("b", 20)], 25);

    expect(proposal?.keptTasks.map((item) => item.id)).toEqual(["a"]);
    expect(proposal?.suggestedMinutesForFirstTask).toBe(25);
    expect(proposal?.rescheduledTasks.map((item) => item.id)).toEqual(["b"]);
  });

  it("does not propose moving completed, skipped, or active tasks", () => {
    const proposal = proposeStudyDayAdjustment(
      [task("done", 30, "completed"), task("skipped", 15, "skipped"), task("active", 20), task("later", 20), task("later-2", 20)],
      10,
      "active",
    );

    expect(proposal?.keptTasks.map((item) => item.id)).toEqual(["later"]);
    expect(proposal?.rescheduledTasks.map((item) => item.id)).toEqual(["later-2"]);
  });

  it("rejects invalid budgets and only offers adjustment when multiple tasks are pending", () => {
    expect(proposeStudyDayAdjustment([task("a", 20), task("b", 20)], 0)).toBeNull();
    expect(proposeStudyDayAdjustment([task("a", 20)], 10)).toBeNull();
  });
});

describe("nextCalendarDate", () => {
  it("advances a calendar day across month and year boundaries", () => {
    expect(nextCalendarDate("2026-12-31")).toBe("2027-01-01");
    expect(nextCalendarDate("2026-02-28")).toBe("2026-03-01");
  });
});
