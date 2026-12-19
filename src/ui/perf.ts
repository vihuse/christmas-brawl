import type * as THREE from 'three';
import { QUALITY_CHOICES, type QualitySetting } from '../render/quality';
import { GpuTimer } from './gpuTimer';
import { storage } from './storage';
import type { FrameWindow } from './matchReport';
import './perf.css';

/** Seconds between two updates of the numbers. */
const WINDOW = 0.5;
/** Windows that "min fps" looks back on: 5 s. */
const HISTORY = 10;
/** A longer gap means that the page was hidden or the match was paused, not slow. */
const PAUSE = 500;

/**
 * Frame rate in the corner, in every build, once the player turns it on in the settings. It always measures. A tap opens the full numbers, the
 * quality setting and a button that copies everything, to send from a phone. The result
 * screen shows the numbers of the whole match (`matchReport.ts`).
 */
export class PerfOverlay {
  private readonly el = document.createElement('div');
  private readonly line: HTMLButtonElement;
  private readonly list: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly qualityButton: HTMLButtonElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly gpu: GpuTimer;
  private open = false;

  private last = 0;
  private started = 0;
  private frames = 0;
  private time = 0;
  private slowest = 0;
  private script = 0;
  private readonly history: number[] = [];
  private stats: [name: string, value: string][] = [];
  /** More numbers for the panel, such as those of the connection. */
  extra: () => [name: string, value: string][] = () => [];
  /** Gets every half second of frames. */
  measured: (window: FrameWindow) => void = () => {};

  constructor(
    overlay: HTMLElement,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly quality: QualitySetting,
  ) {
    this.gpu = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
    this.el.className = 'perf';
    this.el.innerHTML = `
      <button class="line" aria-label="Performance numbers">FPS</button>
      <div class="panel" hidden>
        <dl></dl>
        <div class="buttons"><button class="quality"></button><button class="copy">Copy stats</button></div>
      </div>`;
    const find = <T extends HTMLElement>(selector: string) => this.el.querySelector<T>(selector)!;
    this.line = find('.line');
    this.panel = find('.panel');
    this.list = find('dl');
    this.qualityButton = find('.quality');
    this.copyButton = find('.copy');
    overlay.append(this.el);

    // Closed at first and in every new match, so the numbers never cover play by themselves.
    this.onTap(this.line, () => this.setOpen(!this.open));
    this.onTap(this.qualityButton, () => {
      const next = (QUALITY_CHOICES.indexOf(this.quality.choice) + 1) % QUALITY_CHOICES.length;
      this.quality.choose(QUALITY_CHOICES[next]);
      storage.set('quality', this.quality.choice);
      this.showQuality();
    });
    this.onTap(this.copyButton, () => void this.copy());
    this.showQuality();
    this.setOpen(false);
  }

  /** Call instead of the others while nothing is drawn. */
  pause(): void {
    this.last = -Infinity;
  }

  /** Call before the frame's work. */
  begin(): void {
    this.started = performance.now();
  }

  /** Call right around rendering. */
  beginRender(): void {
    if (this.open) this.gpu.begin();
  }

  /** Call after rendering. */
  end(): void {
    if (this.open) this.gpu.end();
    const gap = this.started - this.last;
    this.last = this.started;
    if (gap > PAUSE) return this.restart();
    this.frames++;
    this.time += gap;
    this.slowest = Math.max(this.slowest, gap);
    this.script += performance.now() - this.started;
    if (this.time >= WINDOW * 1000) this.report();
  }

  private report(): void {
    const { frames, time } = this;
    const fps = (frames * 1000) / time;
    const frameTime = time / frames;
    this.history.push(fps);
    if (this.history.length > HISTORY) this.history.shift();
    if (document.body.classList.contains('playing')) this.quality.measured(fps, time / 1000);
    const { render } = this.renderer.info;
    this.measured({ frames, time, slowest: this.slowest, script: this.script, draws: render.calls, tris: render.triangles });
    this.line.textContent = `${fps.toFixed(0)} fps · ${frameTime.toFixed(1)} ms`;
    if (this.open) {
      this.stats = [
        ['fps', fps.toFixed(0)],
        ['min 5 s', Math.min(...this.history).toFixed(0)],
        ['frame', `${frameTime.toFixed(1)} ms`],
        ['slowest', `${this.slowest.toFixed(1)} ms`],
        ['JS', `${(this.script / frames).toFixed(1)} ms`],
        ['GPU', this.gpu.ms === null ? 'n/a' : `${this.gpu.ms.toFixed(1)} ms`],
        ['draws', String(render.calls)],
        ['tris', render.triangles.toLocaleString('en')],
        ['pixels', `x${this.renderer.getPixelRatio().toFixed(2)}`],
        ['quality', this.quality.level],
        ...this.extra(),
      ];
      this.list.innerHTML = this.stats.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('');
      this.showQuality();
    }
    this.frames = this.time = this.slowest = this.script = 0;
  }

  private restart(): void {
    this.frames = this.time = this.slowest = this.script = 0;
    this.history.length = 0;
  }

  set shown(on: boolean) {
    this.el.hidden = !on;
    if (!on) this.setOpen(false);
  }

  /** Only the fps line, so that the numbers do not cover the match. A tap opens them again. */
  collapse(): void {
    this.setOpen(false);
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.panel.hidden = !open;
    this.el.classList.toggle('open', open);
    this.line.setAttribute('aria-expanded', String(open));
  }

  private showQuality(): void {
    const { choice, level } = this.quality;
    this.qualityButton.textContent = `Quality: ${choice === 'auto' ? `auto (${level})` : choice}`;
  }

  private async copy(): Promise<void> {
    const text = [...this.stats.map(([name, value]) => `${name}: ${value}`), ...this.device()].join('\n');
    this.copyButton.textContent = (await copyText(text)) ? 'Copied' : 'Could not copy';
    setTimeout(() => (this.copyButton.textContent = 'Copy stats'), 1500);
  }

  /** What the numbers depend on: the setting, the screen, the chip and the browser. */
  device(): string[] {
    const canvas = this.renderer.domElement;
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return [
      `build: ${__BUILD__}`,
      `quality: ${this.quality.choice} (${this.quality.level})`,
      `screen: ${window.innerWidth} x ${window.innerHeight} at x${window.devicePixelRatio.toFixed(2)}`,
      `canvas: ${canvas.width} x ${canvas.height}`,
      `chip: ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'}`,
      `browser: ${navigator.userAgent}`,
    ];
  }

  private onTap(button: HTMLButtonElement, act: () => void): void {
    button.addEventListener('click', () => {
      act();
      // Or the next Space or Enter would press it again during play.
      button.blur();
    });
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers only offer the clipboard on https. A phone on the local Wi-Fi uses http.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;top:0;opacity:0;user-select:text;-webkit-user-select:text';
    document.body.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    return done;
  }
}
