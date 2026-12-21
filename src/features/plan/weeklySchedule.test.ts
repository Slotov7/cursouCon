import { describe, expect, it } from "vitest";
import type {
  StudyCycleSlotSummary,
  StudyDayAvailability,
  StudyTaskSummary,
} from "../../shared/desktop/contracts";
import {
  buildWeeklySchedule,
  dateForWeekdayInCurrentWeek,
  nextOccurrenceDateForWeekday,
} from "./weeklySchedule";

describe("weeklySchedule (RF-026)", () => {
  const availability: StudyDayAvailability[] = [
    { weekday: 0, availableMinutes: 0, isRest: true },
    { weekday: 1, availableMinutes: 60, isRest: false },
    { weekday: 2, availableMinutes: 60, isRest: false },
    { weekday: 3, availableMinutes: 0, isRest: true },
    { weekday: 4, availableMinutes: 60, isRest: false },
    { weekday: 5, availableMinutes: 0, isRest: true },
    { weekday: 6, availableMinutes: 0, isRest: true },
  ];

  const cycleSlots: StudyCycleSlotSummary[] = [
    { position: 0, subjectId: "sub-1", subjectName: "Banco de Dados", priority: 5, plannedMinutes: 45 },
    { position: 1, subjectId: "sub-2", subjectName: "Segurança", priority: 4, plannedMinutes: 45 },
    { position: 2, subjectId: "sub-3", subjectName: "Redes", priority: 3, plannedMinutes: 45 },
  ];

  it("projects cycle slots into non-rest days without duplicating minutes", () => {
    const projection = buildWeeklySchedule(availability, cycleSlots, 20);

    expect(projection.totalCycleMinutes).toBe(135);
    expect(projection.totalAllocatedMinutes).toBe(135);
    expect(projection.unallocatedSlots).toHaveLength(0);
    expect(projection.days[0].items).toHaveLength(0); // Domingo descanso
    expect(projection.days[1].items).toHaveLength(1); // Segunda
    expect(projection.days[2].items).toHaveLength(1); // Terça
    expect(projection.days[4].items).toHaveLength(1); // Quinta
  });

  it("flags commitments that already exist as tasks on that weekday so they are not double-counted", () => {
    const existingTasks = new Map<number, StudyTaskSummary[]>([
      [
        1,
        [
          {
            id: "task-1",
            preparationId: "prep-1",
            subjectId: "sub-1",
            subjectName: "Banco de Dados",
            materialId: null,
            materialName: null,
            title: "Estudar Banco de Dados",
            objective: null,
            plannedMinutes: 45,
            scheduledFor: "2026-12-14",
            status: "pending",
          },
        ],
      ],
    ]);

    const projection = buildWeeklySchedule(availability, cycleSlots, 20, existingTasks);
    expect(projection.days[1].items[0].alreadyScheduled).toBe(true);
    expect(projection.days[1].items[0].existingTaskId).toBe("task-1");
    expect(projection.days[2].items[0].alreadyScheduled).toBe(false);
  });

  it("computes the matching ISO date for each weekday in the same week and rolls past weekdays forward", () => {
    // 2026-12-20 é domingo (0)
    expect(dateForWeekdayInCurrentWeek("2026-12-20", 0)).toBe("2026-12-20");
    expect(dateForWeekdayInCurrentWeek("2026-12-20", 1)).toBe("2026-12-21");

    // 2026-12-17 é quinta-feira (4): segunda (1) rola para 2026-12-21 (nunca no passado)
    expect(nextOccurrenceDateForWeekday("2026-12-17", 4)).toBe("2026-12-17");
    expect(nextOccurrenceDateForWeekday("2026-12-17", 1)).toBe("2026-12-21");
  });
});
