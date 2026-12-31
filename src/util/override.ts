import { ZONE_MODE } from "../api/const.js";
import type { ZoneState } from "../api/types.js";

/** A dérogation can only force confort or réduit. */
export type OverrideMode = typeof ZONE_MODE.CONFORT | typeof ZONE_MODE.REDUIT;

/** What `MODE_DERO` takes to end a dérogation. */
export const NO_OVERRIDE = 0;

export const OVERRIDE_MODES: { mode: OverrideMode; name: string }[] = [
  { mode: ZONE_MODE.CONFORT, name: "Confort" },
  { mode: ZONE_MODE.REDUIT, name: "Réduit" },
];

/**
 * The dérogation in effect, read back from the zones.
 *
 * The order is sent to the boiler as a whole, but the result only shows per
 * zone: `DERO` goes true and `MODE` carries the forced mode.
 */
export const activeOverride = (zones: ZoneState[]): OverrideMode | undefined => {
  for (const zone of zones) {
    if (!zone.isOverridden) {
      continue;
    }
    if (zone.mode === ZONE_MODE.CONFORT || zone.mode === ZONE_MODE.REDUIT) {
      return zone.mode;
    }
  }
  return undefined;
};

/** A dérogation replaces the schedule, so it needs a zone that follows one. */
export const hasScheduledZone = (zones: ZoneState[]): boolean =>
  zones.some((zone) => zone.selector === ZONE_MODE.AUTO);
