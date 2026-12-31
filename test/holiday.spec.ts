import { describe, expect, it } from "vitest";
import { buildHolidayRequest } from "../src/api/orders.js";
import { parseSiteState, siteSchema } from "../src/api/types.js";
import { parseConfig } from "../src/config.js";
import { holidayWindow, NO_HOLIDAY } from "../src/util/holiday.js";
import type { PlatformConfig } from "homebridge";

const SITE = "12345678901234";

const config = (extra: Record<string, unknown> = {}): PlatformConfig =>
  ({
    platform: "FrisquetConnect",
    email: "user@example.com",
    password: "secret",
    ...extra,
  }) as PlatformConfig;

const site = (vacances: Record<string, unknown>) => siteSchema.parse({ vacances });

describe("holidayWindow", () => {
  it("runs from midnight today to 23:59 on the last day", () => {
    const now = new Date(2026, 11, 31, 14, 30, 12);
    const window = holidayWindow(now, 7);
    expect(new Date(window.departure * 1000)).toEqual(new Date(2026, 11, 31, 0, 0, 0));
    expect(new Date(window.return * 1000)).toEqual(new Date(2027, 0, 7, 23, 59, 0));
  });

  it("has already begun, so the boiler treats it as active at once", () => {
    const now = new Date(2026, 5, 15, 0, 0, 1);
    const window = holidayWindow(now, 1);
    expect(window.departure * 1000).toBeLessThanOrEqual(now.getTime());
    expect(window.return * 1000).toBeGreaterThan(now.getTime());
  });

  it("does not move the date it was given", () => {
    const now = new Date(2026, 5, 15, 9, 0, 0);
    const before = now.getTime();
    holidayWindow(now, 30);
    expect(now.getTime()).toBe(before);
  });
});

describe("buildHolidayRequest", () => {
  it("sends both dates in one order, as strings", () => {
    const request = buildHolidayRequest(SITE, { departure: 1798671600, return: 1799362740 });
    expect(request.method).toBe("POST");
    expect(request.path).toBe(`/ordres/${SITE}`);
    expect(JSON.parse(request.body)).toEqual([
      { cle: "DATE_DEP_VACANCES", valeur: "1798671600" },
      { cle: "DATE_RET_VACANCES", valeur: "1799362740" },
    ]);
  });

  it("cancels with both dates at zero", () => {
    expect(JSON.parse(buildHolidayRequest(SITE, NO_HOLIDAY).body)).toEqual([
      { cle: "DATE_DEP_VACANCES", valeur: "0" },
      { cle: "DATE_RET_VACANCES", valeur: "0" },
    ]);
  });
});

describe("holiday dates in a site response", () => {
  it.each([
    ["numbers", 1798671600, 1799362740],
    ["strings", "1798671600", "1799362740"],
    ["nothing", null, null],
  ])("accepts %s", (_label, departure, back) => {
    const parsed = siteSchema.safeParse({
      vacances: {
        DATE_DEP_VACANCES: departure,
        DATE_RET_VACANCES: back,
        MODE_VACANCES: true,
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("onHoliday", () => {
  const NOW = 1_800_000_000_000;

  it("follows the boiler's own flag", () => {
    expect(parseSiteState(site({ MODE_VACANCES: true }), NOW).onHoliday).toBe(true);
    expect(parseSiteState(site({ MODE_VACANCES: false }), NOW).onHoliday).toBe(false);
  });

  it("is true inside the dates even before the flag catches up", () => {
    const vacances = {
      MODE_VACANCES: false,
      DATE_DEP_VACANCES: NOW / 1000 - 3600,
      DATE_RET_VACANCES: String(NOW / 1000 + 3600),
    };
    expect(parseSiteState(site(vacances), NOW).onHoliday).toBe(true);
  });

  it("is false before the departure, after the return, and once cancelled", () => {
    const later = { DATE_DEP_VACANCES: NOW / 1000 + 60, DATE_RET_VACANCES: NOW / 1000 + 3600 };
    const over = { DATE_DEP_VACANCES: NOW / 1000 - 3600, DATE_RET_VACANCES: NOW / 1000 - 60 };
    const cancelled = { DATE_DEP_VACANCES: 0, DATE_RET_VACANCES: 0 };
    expect(parseSiteState(site(later), NOW).onHoliday).toBe(false);
    expect(parseSiteState(site(over), NOW).onHoliday).toBe(false);
    expect(parseSiteState(site(cancelled), NOW).onHoliday).toBe(false);
  });
});

describe("holidayDays", () => {
  it("defaults to 30", () => {
    expect(parseConfig(config()).holidayDays).toBe(30);
  });

  it("keeps a valid length", () => {
    expect(parseConfig(config({ holidayDays: 10 })).holidayDays).toBe(10);
  });

  it("clamps to between 1 and 365", () => {
    expect(parseConfig(config({ holidayDays: 0 })).holidayDays).toBe(1);
    expect(parseConfig(config({ holidayDays: 4000 })).holidayDays).toBe(365);
  });

  it("falls back to the default for anything that is not a whole number", () => {
    expect(parseConfig(config({ holidayDays: "soon" })).holidayDays).toBe(30);
    expect(parseConfig(config({ holidayDays: 2.5 })).holidayDays).toBe(30);
  });
});
