import type { CharacteristicValue, PlatformAccessory, Service } from "homebridge";
import type { SiteState } from "../api/types.js";
import type { FrisquetConnectPlatform } from "../platform.js";
import { WriteCoalescer } from "../util/coalesce.js";
import { holidayWindow, NO_HOLIDAY } from "../util/holiday.js";
import { HOLIDAY_DEVICE_ID } from "../util/identity.js";
import { setAccessoryInformation } from "./information.js";

/**
 * How long an accepted order outranks what the boiler reports.
 *
 * The boiler only uplinks every few minutes, so the read that follows a write
 * can still carry the old state. Without this the switch could flip back a few
 * seconds after being touched.
 */
const CONFIRM_WINDOW_MS = 30 * 60 * 1000;

/**
 * Holiday mode as a switch.
 *
 * On starts a holiday today for `holidayDays` days; off cancels it. A holiday
 * scheduled from the Frisquet app shows as on once it has begun.
 */
export class HolidayAccessory {
  readonly #service: Service;
  readonly #writer: WriteCoalescer<{ on: boolean }>;

  /** Last state read from the boiler, or accepted by it. */
  #reported: boolean;
  /** What HomeKit shows. */
  #on: boolean;
  #confirmUntil = 0;

  constructor(
    private readonly platform: FrisquetConnectPlatform,
    accessory: PlatformAccessory,
    site: SiteState,
  ) {
    this.#reported = site.onHoliday;
    this.#on = this.#reported;

    const { Service, Characteristic } = this.platform;
    setAccessoryInformation(this.platform, accessory, site, HOLIDAY_DEVICE_ID);

    // Holiday mode was a read-only occupancy sensor before it became a switch.
    const legacy = accessory.getService(Service.OccupancySensor);
    if (legacy) {
      accessory.removeService(legacy);
    }

    this.#service =
      accessory.getService(Service.Switch) ??
      accessory.addService(Service.Switch, accessory.displayName);

    this.#writer = new WriteCoalescer<{ on: boolean }>(
      this.platform.options.writeDebounceMs,
      ({ on }) => this.#send(on),
      (error) => {
        this.platform.log.error(`Failed to set holiday mode: ${String(error)}`);
        this.#on = this.#reported;
        this.#pushToHomeKit();
      },
    );

    this.#service
      .getCharacteristic(Characteristic.On)
      .onGet(() => this.#on)
      .onSet((value: CharacteristicValue) => {
        this.#on = Boolean(value);
        this.platform.log.info(`Turning holiday mode ${this.#on ? "on" : "off"}`);
        this.#writer.submit({ on: this.#on });
      });

    this.#pushToHomeKit();
  }

  update(site: SiteState): void {
    if (site.onHoliday !== this.#reported && Date.now() < this.#confirmUntil) {
      // The boiler has not caught up with the order it just accepted.
      return;
    }
    this.#confirmUntil = 0;
    this.#reported = site.onHoliday;
    this.#on = this.#reported;
    this.#pushToHomeKit();
  }

  dispose(): void {
    this.#writer.dispose();
  }

  #pushToHomeKit(): void {
    this.#service.updateCharacteristic(this.platform.Characteristic.On, this.#on);
  }

  async #send(on: boolean): Promise<void> {
    if (on === this.#reported) {
      return;
    }
    const window = on ? holidayWindow(new Date(), this.platform.options.holidayDays) : NO_HOLIDAY;
    await this.platform.client.sendHoliday(this.platform.siteId, window);
    if (on) {
      const back = new Date(window.return * 1000).toLocaleDateString();
      this.platform.log.info(`Holiday mode is on until ${back}`);
    }
    this.#reported = on;
    this.#confirmUntil = Date.now() + CONFIRM_WINDOW_MS;
    this.platform.scheduleRefresh();
  }
}
