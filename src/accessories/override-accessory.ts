import type { CharacteristicValue, PlatformAccessory, Service } from "homebridge";
import { parseSiteState, parseZoneState, type Site, type ZoneState } from "../api/types.js";
import type { FrisquetConnectPlatform } from "../platform.js";
import { WriteCoalescer } from "../util/coalesce.js";
import { OVERRIDE_DEVICE_ID } from "../util/identity.js";
import {
  activeOverride,
  hasScheduledZone,
  NO_OVERRIDE,
  OVERRIDE_MODES,
  type OverrideMode,
} from "../util/override.js";
import { setAccessoryInformation } from "./information.js";

/**
 * How long an accepted order outranks what the boiler reports.
 *
 * `DERO` and `MODE` are only recomputed on the boiler's uplink, so the read
 * that follows a write still carries the old state.
 */
const CONFIRM_WINDOW_MS = 30 * 60 * 1000;

/**
 * The dérogation as two switches, at most one of which is on.
 *
 * A dérogation forces confort or réduit until the schedule's next change, then
 * ends by itself. It is the boiler's own "just for now" — unlike the
 * thermostat's target state, which changes the mode for good.
 */
export class OverrideAccessory {
  readonly #switches = new Map<OverrideMode, Service>();
  readonly #writer: WriteCoalescer<{ mode: number }>;

  #zones: ZoneState[];
  /** Last dérogation read from the boiler, or accepted by it. */
  #reported: OverrideMode | undefined;
  /** What HomeKit shows. */
  #selected: OverrideMode | undefined;
  #confirmUntil = 0;

  constructor(
    private readonly platform: FrisquetConnectPlatform,
    accessory: PlatformAccessory,
    site: Site,
  ) {
    this.#zones = site.zones.map((zone) => parseZoneState(zone));
    this.#reported = activeOverride(this.#zones);
    this.#selected = this.#reported;

    const { Service, Characteristic } = this.platform;
    setAccessoryInformation(this.platform, accessory, parseSiteState(site), OVERRIDE_DEVICE_ID);

    this.#writer = new WriteCoalescer<{ mode: number }>(
      this.platform.options.writeDebounceMs,
      ({ mode }) => this.#send(mode),
      (error) => {
        this.platform.log.error(`Failed to set the dérogation: ${String(error)}`);
        this.#selected = this.#reported;
        this.#pushToHomeKit();
      },
    );

    for (const { mode, name } of OVERRIDE_MODES) {
      const subtype = `dero-${mode}`;
      let service = accessory.getServiceById(Service.Switch, subtype);
      if (!service) {
        service = accessory.addService(Service.Switch, name, subtype);
        // Without ConfiguredName the Home app labels both switches alike. Set
        // only on creation, so a rename in the Home app sticks.
        service.addOptionalCharacteristic(Characteristic.ConfiguredName);
        service.setCharacteristic(Characteristic.ConfiguredName, name);
      }
      service
        .getCharacteristic(Characteristic.On)
        .onGet(() => this.#selected === mode)
        .onSet((value: CharacteristicValue) => {
          this.#onSet(mode, name, Boolean(value));
        });
      this.#switches.set(mode, service);
    }

    this.#pushToHomeKit();
  }

  update(site: Site): void {
    this.#zones = site.zones.map((zone) => parseZoneState(zone));
    const reported = activeOverride(this.#zones);
    if (reported !== this.#reported && Date.now() < this.#confirmUntil) {
      // The boiler has not caught up with the order it just accepted.
      return;
    }
    this.#confirmUntil = 0;
    this.#reported = reported;
    this.#selected = reported;
    this.#pushToHomeKit();
  }

  dispose(): void {
    this.#writer.dispose();
  }

  #onSet(mode: OverrideMode, name: string, on: boolean): void {
    if (on) {
      this.#selected = mode;
      this.platform.log.info(`Forcing ${name} until the schedule's next change`);
      if (!hasScheduledZone(this.#zones)) {
        this.platform.log.warn(
          "No zone is following its schedule, so the dérogation may have no effect. Set a zone to Auto first.",
        );
      }
    } else if (this.#selected === mode) {
      this.#selected = undefined;
      this.platform.log.info("Ending the dérogation");
    } else {
      // A scene moving from one mode to the other also turns the old one off,
      // and may do so last. Only the selected switch going off means "end".
      return;
    }
    this.#pushToHomeKit();
    this.#writer.submit({ mode: this.#selected ?? NO_OVERRIDE });
  }

  #pushToHomeKit(): void {
    for (const [mode, service] of this.#switches) {
      service.updateCharacteristic(this.platform.Characteristic.On, this.#selected === mode);
    }
  }

  async #send(mode: number): Promise<void> {
    const target = OVERRIDE_MODES.find((candidate) => candidate.mode === mode)?.mode;
    if (target === this.#reported) {
      return;
    }
    await this.platform.client.sendOverride(this.platform.siteId, mode);
    this.#reported = target;
    this.#confirmUntil = Date.now() + CONFIRM_WINDOW_MS;
    this.platform.scheduleRefresh();
  }
}
