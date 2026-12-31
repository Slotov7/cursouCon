import { describe, expect, it } from "vitest";
import { mapKnowledgeLevelToPriority } from "./StudyCyclePanel";

describe("mapKnowledgeLevelToPriority", () => {
  it("atribui prioridade 1 (alta) para níveis 0 a 3 alinhado ao rótulo da UI", () => {
    expect(mapKnowledgeLevelToPriority(0)).toBe(1);
    expect(mapKnowledgeLevelToPriority(3)).toBe(1);
    expect(mapKnowledgeLevelToPriority(4)).toBe(2);
    expect(mapKnowledgeLevelToPriority(6)).toBe(3);
    expect(mapKnowledgeLevelToPriority(8)).toBe(4);
    expect(mapKnowledgeLevelToPriority(10)).toBe(5);
  });
});
