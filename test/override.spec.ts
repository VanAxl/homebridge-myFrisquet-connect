import type { PlatformConfig } from "homebridge";
import { describe, expect, it } from "vitest";
import { ZONE_MODE } from "../src/api/const.js";
import { buildOverrideRequest } from "../src/api/orders.js";
import { parseConfig } from "../src/config.js";
import { activeOverride, hasScheduledZone, NO_OVERRIDE } from "../src/util/override.js";
import { makeZoneState } from "./helpers.js";

const SITE = "12345678901234";

const config = (extra: Record<string, unknown> = {}): PlatformConfig =>
  ({
    platform: "FrisquetConnect",
    email: "user@example.com",
    password: "secret",
    ...extra,
  }) as PlatformConfig;

describe("buildOverrideRequest", () => {
  it("sends the mode as a string, with no zone suffix", () => {
    const request = buildOverrideRequest(SITE, ZONE_MODE.REDUIT);
    expect(request.path).toBe(`/ordres/${SITE}`);
    expect(JSON.parse(request.body)).toEqual([{ cle: "MODE_DERO", valeur: "7" }]);
  });

  it("ends a dérogation with zero", () => {
    expect(JSON.parse(buildOverrideRequest(SITE, NO_OVERRIDE).body)).toEqual([
      { cle: "MODE_DERO", valeur: "0" },
    ]);
  });
});

describe("activeOverride", () => {
  it("is nothing while no zone is overridden", () => {
    // MODE is 6 here because the schedule says so, not because of a dérogation.
    const zones = [makeZoneState({ mode: ZONE_MODE.CONFORT, isOverridden: false })];
    expect(activeOverride(zones)).toBeUndefined();
  });

  it("is the mode of the overridden zone", () => {
    const zones = [
      makeZoneState({ identifier: "Z1", selector: ZONE_MODE.CONFORT, isOverridden: false }),
      makeZoneState({ identifier: "Z2", mode: ZONE_MODE.REDUIT, isOverridden: true }),
    ];
    expect(activeOverride(zones)).toBe(ZONE_MODE.REDUIT);
  });

  it("ignores an override onto a mode a dérogation cannot set", () => {
    const zones = [makeZoneState({ mode: ZONE_MODE.HORS_GEL, isOverridden: true })];
    expect(activeOverride(zones)).toBeUndefined();
  });
});

describe("hasScheduledZone", () => {
  it("is true when at least one zone is on auto", () => {
    const zones = [
      makeZoneState({ selector: ZONE_MODE.CONFORT }),
      makeZoneState({ selector: ZONE_MODE.AUTO }),
    ];
    expect(hasScheduledZone(zones)).toBe(true);
  });

  it("is false when every zone is on a permanent mode", () => {
    expect(hasScheduledZone([makeZoneState({ selector: ZONE_MODE.HORS_GEL })])).toBe(false);
    expect(hasScheduledZone([])).toBe(false);
  });
});

describe("exposeOverride", () => {
  it("is off by default", () => {
    expect(parseConfig(config()).exposeOverride).toBe(false);
    expect(parseConfig(config({ exposeOverride: true })).exposeOverride).toBe(true);
  });
});
