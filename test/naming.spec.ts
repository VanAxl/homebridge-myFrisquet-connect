import { describe, expect, it } from "vitest";
import { parseZoneState, zoneSchema } from "../src/api/types.js";
import { homeKitName } from "../src/util/naming.js";

/** The rule HAP-NodeJS checks every name against. */
const HAP_NAME = /^[\p{L}\p{N}][\p{L}\p{N}\p{Zs}\u2019'&!._:;()/,-]*[\p{L}\p{N}]$/u;

describe("homeKitName", () => {
  it("leaves a valid name alone", () => {
    expect(homeKitName("RDC", "Z1")).toBe("RDC");
    expect(homeKitName("Salle d'eau", "Z1")).toBe("Salle d'eau");
    expect(homeKitName("Chambre (étage)", "Z1")).toBe("Chambre (étage");
  });

  it("spells out a plus sign", () => {
    expect(homeKitName("R+1", "Z2")).toBe("R Plus 1");
    expect(homeKitName("Eco +", "Z2")).toBe("Eco Plus");
  });

  it("drops characters HomeKit rejects and trims the ends", () => {
    expect(homeKitName("  Salon * ", "Z1")).toBe("Salon");
    expect(homeKitName("Bureau #2", "Z1")).toBe("Bureau 2");
    expect(homeKitName("Séjour.", "Z1")).toBe("Séjour");
  });

  it("falls back when nothing usable is left", () => {
    expect(homeKitName("***", "Z3")).toBe("Z3");
    expect(homeKitName("", "Z3")).toBe("Z3");
  });

  it.each(["R+1", "Eco +", "  Salon * ", "Bureau #2", "Chambre (étage)", "a"])(
    "always produces a name HAP accepts, or a single character: %s",
    (label) => {
      const name = homeKitName(label, "Z1");
      expect(name.length === 1 || HAP_NAME.test(name)).toBe(true);
    },
  );
});

describe("zone names", () => {
  it("are made safe for HomeKit as they are parsed", () => {
    const zone = zoneSchema.parse({ identifiant: "Z2", numero: 2, nom: "R+1" });
    expect(parseZoneState(zone).name).toBe("R Plus 1");
  });
});
