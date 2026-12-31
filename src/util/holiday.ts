/** A holiday period as the wire wants it: epoch seconds. */
export type HolidayWindow = { departure: number; return: number };

/** What cancels holiday mode: both dates at zero. */
export const NO_HOLIDAY: HolidayWindow = { departure: 0, return: 0 };

const MS_PER_SECOND = 1000;

/**
 * The period to send when holiday mode is switched on from HomeKit.
 *
 * A switch carries no dates, so the holiday starts today and lasts `days`
 * days. Whole days in the host's local time — midnight today to 23:59 on the
 * last day — because that is what the Frisquet app itself deals in.
 */
export const holidayWindow = (now: Date, days: number): HolidayWindow => {
  const departure = new Date(now);
  departure.setHours(0, 0, 0, 0);

  const back = new Date(departure);
  back.setDate(back.getDate() + days);
  back.setHours(23, 59, 0, 0);

  return {
    departure: Math.floor(departure.getTime() / MS_PER_SECOND),
    return: Math.floor(back.getTime() / MS_PER_SECOND),
  };
};
