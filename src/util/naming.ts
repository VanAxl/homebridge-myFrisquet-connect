/**
 * A label HomeKit will accept as an accessory or service name.
 *
 * HomeKit wants a name that starts and ends with a letter or digit, with only
 * a short list of punctuation in between. Anything else earns a warning from
 * HAP and can stop the Home app from adding the accessory at all — and the
 * names come from what the owner typed in the Frisquet app, where "R+1" is a
 * perfectly good name for the first floor.
 */
export const homeKitName = (label: string, fallback: string): string => {
  const cleaned = label
    .replaceAll("+", " Plus ")
    .replaceAll(/[^\p{L}\p{N}\p{Zs}\u2019'&!._:;()/,-]/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/[^\p{L}\p{N}]+$/u, "");
  return cleaned.length > 0 ? cleaned : fallback;
};
