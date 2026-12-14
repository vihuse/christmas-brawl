// Which quality level to draw with: the player's choice, or found out by itself.
import { AUTO_QUALITY } from './config';

export type QualityLevel = 'low' | 'high';
export type QualityChoice = 'auto' | QualityLevel;
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', 'high', 'low'];

/**
 * 'auto' starts high. On a phone it goes down to low after a few slow seconds of
 * play, and stays there until the page is loaded again.
 */
export class QualitySetting {
  private slowFor = 0;
  private tooSlow = false;

  constructor(
    private readonly phone: boolean,
    private picked: QualityChoice,
    private readonly onChange: (level: QualityLevel) => void,
  ) {}

  get choice(): QualityChoice {
    return this.picked;
  }
  get level(): QualityLevel {
    return this.picked === 'auto' ? (this.tooSlow ? 'low' : 'high') : this.picked;
  }

  choose(choice: QualityChoice): void {
    const before = this.level;
    this.picked = choice;
    this.slowFor = 0;
    this.tooSlow = false;
    if (this.level !== before) this.onChange(this.level);
  }

  /** Reports the frame rate of the last `seconds` of play. */
  measured(fps: number, seconds: number): void {
    if (this.picked !== 'auto' || !this.phone || this.tooSlow) return;
    this.slowFor = fps < AUTO_QUALITY.minFps ? this.slowFor + seconds : 0;
    if (this.slowFor < AUTO_QUALITY.seconds) return;
    this.tooSlow = true;
    this.onChange(this.level);
  }
}
