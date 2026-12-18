// Numbers of one whole match, for playtests: shown short on the result screen, copied in full.

/** Half a second of frames, as the perf line measures it. */
export interface FrameWindow {
  frames: number;
  /** All in ms. */
  time: number;
  slowest: number;
  script: number;
  draws: number;
  tris: number;
}

/** The connection at one moment. All times in ms. */
export interface NetNumbers {
  ping: number | null;
  /** How far the others are drawn behind the player's own unit. */
  others: number;
  /** Corrections of the own unit since the match began, and the biggest, in units. */
  fixes: number;
  biggest: number;
}

export class MatchReport {
  private title = '';
  private options = '';
  private frames = 0;
  private time = 0;
  private slowest = 0;
  private script = 0;
  private minFps = Infinity;
  private draws = 0;
  private tris = 0;
  private readonly pings: number[] = [];
  private readonly others: number[] = [];
  private net: NetNumbers | null = null;

  /**
   * @param title such as "Duel, Archer"
   * @param options of the URL, such as "lag=100"
   */
  begin(title: string, options = ''): void {
    this.title = title;
    this.options = options;
    this.frames = this.time = this.slowest = this.script = this.draws = this.tris = 0;
    this.minFps = Infinity;
    this.pings.length = this.others.length = 0;
    this.net = null;
  }

  frameWindow(w: FrameWindow, net: NetNumbers | null): void {
    this.frames += w.frames;
    this.time += w.time;
    this.slowest = Math.max(this.slowest, w.slowest);
    this.script += w.script;
    this.minFps = Math.min(this.minFps, (w.frames * 1000) / w.time);
    this.draws = Math.max(this.draws, w.draws);
    this.tris = Math.max(this.tris, w.tris);
    if (!net) return;
    this.net = net;
    if (net.ping !== null) this.pings.push(net.ping);
    this.others.push(net.others);
  }

  /** A few lines for the result screen. */
  get lines(): string[] {
    if (!this.frames) return [];
    const seconds = this.time / 1000;
    const length = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    const lines = [
      `${this.title} · ${length}${this.options ? ` · ${this.options}` : ''}`,
      `fps ${this.avgFps.toFixed(0)} average, ${this.minFps.toFixed(0)} lowest · slowest frame ${this.slowest.toFixed(0)} ms`,
    ];
    const { net } = this;
    if (net) {
      lines.push(
        `ping ${range(this.pings)} · ${net.fixes} fixes, biggest ${net.biggest.toFixed(2)} · others ${range(this.others)} behind`,
      );
    }
    return lines;
  }

  /** The same and what the match cost, without the device. */
  get allLines(): string[] {
    if (!this.frames) return [];
    return [
      ...this.lines,
      `JS ${(this.script / Math.max(1, this.frames)).toFixed(1)} ms per frame · up to ${this.draws} draws, ${this.tris.toLocaleString('en')} tris`,
    ];
  }

  /** Everything, to paste into a message. */
  text(device: string[]): string {
    return [...this.allLines, ...device].join('\n');
  }

  private get avgFps(): number {
    return (this.frames * 1000) / this.time;
  }
}

/** "115 ms", or "110-140 ms, mostly 115" when it changed. */
function range(values: number[]): string {
  if (!values.length) return '?';
  const sorted = [...values].sort((a, b) => a - b);
  const low = sorted[0].toFixed(0);
  const high = sorted.at(-1)!.toFixed(0);
  const middle = sorted[Math.floor(sorted.length / 2)].toFixed(0);
  return low === high ? `${low} ms` : `${low}-${high} ms, mostly ${middle}`;
}
