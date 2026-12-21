import { describe, expect, it } from "vitest";
import { getDailyQuote, MOTIVATIONAL_QUOTES } from "./motivationalQuotes";

describe("motivationalQuotes", () => {
  it("provides a non-empty list of quotes with authors", () => {
    expect(MOTIVATIONAL_QUOTES.length).toBeGreaterThanOrEqual(20);
    for (const quote of MOTIVATIONAL_QUOTES) {
      expect(quote.text.trim().length).toBeGreaterThan(10);
      expect(quote.author.trim().length).toBeGreaterThan(1);
    }
  });

  it("returns deterministic quote for the same date and rotates with offset", () => {
    const first = getDailyQuote("2026-12-20", 0);
    const same = getDailyQuote("2026-12-20", 0);
    const next = getDailyQuote("2026-12-20", 1);

    expect(first).toEqual(same);
    expect(next).not.toEqual(first);
  });
});
