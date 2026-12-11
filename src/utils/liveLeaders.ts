export const horizons = [30, 300] as const;
export type Horizon = typeof horizons[number];
export const minGain: Record<Horizon, number> = { 30: 0.25, 300: 0.75 };
export const minVolumeRatio = 1.5;

export interface LeaderRow {
  symbol: string;
  gain: number;
  acceleration: number;
  volume: number;
  ratio: number;
}

export interface LeaderBoard {
  rows: LeaderRow[];
  ready: number;
}

export interface LeaderSnapshot {
  boards: Record<Horizon, LeaderBoard>;
  seen: number;
  live: boolean;
  elapsed: number;
}

export function emptySnapshot(): LeaderSnapshot {
  return { boards: { 30: { rows: [], ready: 0 }, 300: { rows: [], ready: 0 } }, seen: 0, live: false, elapsed: 0 };
}

// One closing observation per exchange second, plus slack for quiet boundaries.
const capacity = 610;
const tolerance = 4;

export class ContractTape {
  private times = new Float64Array(capacity);
  private prices = new Float64Array(capacity);
  private totals = new Float64Array(capacity);
  private minute = -1;
  private closed = false;
  private turnover = 0;
  private previousMinutes = 0;
  private lastEvent = -1;
  lastSecond = -1;

  record(eventMs: number, minute: number, price: number, turnover: number, closed: boolean) {
    if (![eventMs, minute, price, turnover].every(Number.isFinite) || minute <= 0 || minute % 60_000 ||
        price <= 0 || turnover < 0 || eventMs < minute || minute < this.minute) return;
    // A final kline can arrive just after the next minute starts.
    const time = Math.min(eventMs, minute + 59_999);
    if (time < this.lastEvent || (minute === this.minute && (this.closed || turnover < this.turnover))) return;
    if (minute !== this.minute) {
      if (this.minute + 60_000 === minute && this.closed) {
        this.previousMinutes += this.turnover;
      } else {
        this.times.fill(0);
        this.previousMinutes = 0;
      }
      this.minute = minute;
    }
    this.closed = closed;
    this.turnover = turnover;
    this.lastEvent = time;
    this.lastSecond = Math.floor(time / 1000);
    const slot = this.lastSecond % capacity;
    this.times[slot] = this.lastSecond;
    this.prices[slot] = price;
    this.totals[slot] = this.previousMinutes + turnover;
  }

  private slotAt(second: number) {
    for (let offset = 0; offset <= tolerance; offset++) {
      const t = second - offset;
      if (this.times[t % capacity] === t) return t % capacity;
    }
    return -1;
  }

  collect(symbol: string, now: number, window: Horizon, board: LeaderBoard) {
    if (this.lastSecond < now - tolerance || this.lastSecond > now) return;
    const end = this.lastSecond % capacity;
    const middle = this.slotAt(this.lastSecond - window);
    const start = this.slotAt(this.lastSecond - 2 * window);
    if (middle < 0 || start < 0) return;
    board.ready++;
    const gain = 100 * (this.prices[end] / this.prices[middle] - 1);
    const previousGain = 100 * (this.prices[middle] / this.prices[start] - 1);
    const acceleration = gain - previousGain;
    const volume = this.totals[end] - this.totals[middle];
    const priorVolume = this.totals[middle] - this.totals[start];
    if (gain < minGain[window] || acceleration <= 0 || priorVolume <= 0) return;
    const ratio = volume / priorVolume;
    if (ratio >= minVolumeRatio) board.rows.push({ symbol, gain, acceleration, volume, ratio });
  }
}
