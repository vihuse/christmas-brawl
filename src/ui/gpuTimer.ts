/** WebGL's timer extension. Not in the TypeScript types, and some browsers leave it out. */
interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Measures how long the graphics chip works on a frame. Answers come some frames later. */
export class GpuTimer {
  /** Milliseconds of the last measured frame, null if unknown or not supported. */
  ms: number | null = null;
  private readonly ext: TimerExtension | null;
  private query: WebGLQuery | null = null;
  private state: 'free' | 'measuring' | 'waiting' = 'free';

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  }

  begin(): void {
    const { gl, ext } = this;
    if (!ext) return;
    if (this.state === 'waiting') this.read(ext);
    if (this.state !== 'free') return;
    this.query ??= gl.createQuery();
    if (!this.query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
    this.state = 'measuring';
  }

  end(): void {
    if (!this.ext || this.state !== 'measuring') return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.state = 'waiting';
  }

  private read(ext: TimerExtension): void {
    const { gl, query } = this;
    if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
    // Disjoint: the chip changed speed in between, so the number means nothing.
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
    this.state = 'free';
  }
}
