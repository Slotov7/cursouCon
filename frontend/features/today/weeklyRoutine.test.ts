import { describe, expect, it } from "vitest";
import {
  getPendingRoutineItemsForDate,
  getWeekdayFromIsoDate,
  type WeeklyRoutineItem,
} from "./weeklyRoutine";

describe("weeklyRoutine", () => {
  it("calcula corretamente o dia da semana a partir de YYYY-MM-DD", () => {
    // 2026-12-30 é Quarta-feira (3); 2026-12-31 é Quinta-feira (4)
    expect(getWeekdayFromIsoDate("2026-12-30")).toBe(3);
    expect(getWeekdayFromIsoDate("2026-12-31")).toBe(4);
  });

  it("retorna itens da rotina do dia e oculta os já presentes em existingTasks", () => {
    const items: WeeklyRoutineItem[] = [
      { id: "1", weekday: 3, subjectId: "sub-pt", subjectName: "Português", plannedMinutes: 60 },
      { id: "2", weekday: 3, subjectId: "sub-dc", subjectName: "Direito Constitucional", plannedMinutes: 45 },
      { id: "3", weekday: 4, subjectId: "sub-da", subjectName: "Direito Administrativo", plannedMinutes: 50 },
    ];

    const pendingOnWed = getPendingRoutineItemsForDate(items, "2026-12-30", [
      {
        id: "task-1",
        preparationId: "prep-1",
        subjectId: "sub-pt",
        subjectName: "Português",
        materialId: null,
        materialName: null,
        title: "Estudo de Português",
        objective: null,
        scheduledFor: "2026-12-30",
        plannedMinutes: 60,
        status: "pending",
      },
    ]);

    expect(pendingOnWed).toHaveLength(1);
    expect(pendingOnWed[0].subjectName).toBe("Direito Constitucional");
  });
});
