import { describe, expect, it } from "vitest";
import {
  hasSeenOnboardingTour,
  initialStepIndexForView,
  markOnboardingTourSeen,
  ONBOARDING_STEPS,
} from "./onboardingSteps";

describe("onboardingSteps", () => {
  it("maps views to their contextual tutorial step", () => {
    expect(ONBOARDING_STEPS.length).toBeGreaterThanOrEqual(5);
    expect(initialStepIndexForView("plan")).toBe(1);
    expect(initialStepIndexForView("materials")).toBe(3);
    expect(initialStepIndexForView("flashcards")).toBe(4);
    expect(initialStepIndexForView("explore")).toBe(5);
  });

  it("persists seen state per workspace without failing on empty storage", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    expect(hasSeenOnboardingTour("ws-1", fakeStorage)).toBe(false);
    markOnboardingTourSeen("ws-1", fakeStorage);
    expect(hasSeenOnboardingTour("ws-1", fakeStorage)).toBe(true);
    expect(hasSeenOnboardingTour("ws-2", fakeStorage)).toBe(false);
  });
});
