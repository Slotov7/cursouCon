import { describe, expect, it } from "vitest";
import { clampPomodoroMinutes } from "./usePersistentPomodoro";

describe("clampPomodoroMinutes", () => {
  it("aceita presets de alarme de até 2h (120 min) e aplica limites", () => {
    expect(clampPomodoroMinutes(120, 25, 15, 180)).toBe(120);
    expect(clampPomodoroMinutes(5, 25, 15, 180)).toBe(15);
    expect(clampPomodoroMinutes(240, 25, 15, 180)).toBe(180);
    expect(clampPomodoroMinutes("invalid", 25, 15, 180)).toBe(25);
  });
});
