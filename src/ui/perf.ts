import type * as THREE from 'three';

/** Opened with ?perf. Frame rate and what the last frame cost to draw. */
export class PerfOverlay {
  private readonly el = document.createElement('pre');
  private frames = 0;
  private slowest = 0;
  private since = performance.now();
  private last = this.since;

  constructor(overlay: HTMLElement, private readonly renderer: THREE.WebGLRenderer) {
    this.el.style.cssText =
      'position:absolute;margin:0;left:calc(8px + env(safe-area-inset-left));top:calc(64px + env(safe-area-inset-top));' +
      'padding:8px 10px;background:#000a;color:#9f9;border-radius:6px;font:12px/1.4 monospace';
    overlay.append(this.el);
  }

  /** Call after rendering. */
  update(): void {
    const now = performance.now();
    this.frames++;
    this.slowest = Math.max(this.slowest, now - this.last);
    this.last = now;
    if (now - this.since < 500) return;
    const { render } = this.renderer.info;
    const canvas = this.renderer.domElement;
    this.el.textContent = [
      `fps        ${((this.frames * 1000) / (now - this.since)).toFixed(0)}`,
      `slowest    ${this.slowest.toFixed(1)} ms`,
      `draw calls ${render.calls}`,
      `triangles  ${render.triangles.toLocaleString('en')}`,
      `pixels     ${canvas.width} x ${canvas.height}`,
    ].join('\n');
    this.frames = 0;
    this.slowest = 0;
    this.since = now;
  }
}
