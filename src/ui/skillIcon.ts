import type { SkillDef } from '../data/types';
import type { Unit } from '../sim/unit';
import './skillIcon.css';

const ICONS: Record<SkillDef['icon'], string> = {
  arrow: '<path d="M13 35 39 9M26 9h13v13M13 35H5M13 35v8M19 29h-8M19 29v8"/>',
  shield: '<path d="M24 6 40 12v12c0 10-7 15-16 18C15 39 8 34 8 24V12z"/>',
  // A plus in a circle.
  heal: '<circle cx="24" cy="24" r="18"/><path d="M24 15v18M15 24h18"/>',
  skull: '<path d="M24 5c10 0 17 7 17 16 0 6-3 10-7 12v8H14v-8c-4-2-7-6-7-12C7 12 14 5 24 5zM21 41v-5M27 41v-5"/><circle cx="17.5" cy="22" r="2.5"/><circle cx="30.5" cy="22" r="2.5"/>',
  // Open jaws with teeth.
  trap: '<path d="M6 26a18 13 0 0 0 36 0M6 26h36M10 26l4-11 5 11 5-13 5 13 5-11 4 11"/><circle cx="24" cy="33" r="2.5"/>',
  // Two crossed axes.
  fury: '<path d="M12 41 34 12M36 41 14 12M29 9c5-3 10-1 13 4l-9 8zM19 9C14 6 9 8 6 13l9 8z"/>',
};

/**
 * The player's skill in the bottom right corner. It fills with the super charge
 * and glows when ready. On touch it sits under the skill stick, as its face.
 */
export class SkillIcon {
  private readonly el = document.createElement('div');
  private readonly picture: SVGElement;
  private icon?: SkillDef['icon'];
  private charge = -1;

  constructor(overlay: HTMLElement) {
    this.el.className = 'skill-icon';
    this.el.innerHTML = '<div class="fill"></div><svg viewBox="0 0 48 48"></svg><b>READY</b>';
    this.picture = this.el.querySelector('svg')!;
    // First, so the sticks are drawn on top of it.
    overlay.prepend(this.el);
  }

  /** @param unit the player's unit, or null outside a match and after death */
  update(unit: Unit | null): void {
    const skill = unit?.def.skill;
    this.el.hidden = !skill;
    if (!unit || !skill) return;
    if (skill.icon !== this.icon) {
      this.icon = skill.icon;
      this.picture.innerHTML = ICONS[skill.icon];
    }
    if (unit.superCharge === this.charge) return;
    this.charge = unit.superCharge;
    this.el.style.setProperty('--charge', String(this.charge));
    this.el.classList.toggle('ready', this.charge === 1);
  }
}
