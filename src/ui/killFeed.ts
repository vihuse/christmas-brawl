import * as THREE from 'three';
import { teamColor } from '../render/teamColors';
import type { Unit } from '../sim/unit';
import type { SimEvent } from '../sim/world';
import './killFeed.css';
import { keyOf } from './scoreTable';

/** How many lines there are at most. */
const MOST = 3;
/** Seconds until a line is gone. The fade at its end is in killFeed.css. */
const STAYS = 3.4;
/** The lines are dark, and so are some team colours: names get this much white. */
const LIGHTER = 0.28;
const WHITE = new THREE.Color(0xffffff);

const SYMBOLS = {
  swords: '<path d="M3 2l8.5 8.5M13 2l-8.5 8.5M2.5 9.5l4 4M13.5 9.5l-4 4M4.5 11.5L2.5 13.5M11.5 11.5l2 2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  meteor: '<path d="M14.5 1.5L5 6l5 5z" fill="#ff8a1f"/><circle cx="6" cy="10" r="4.2" fill="#c9b8a8"/><circle cx="5" cy="9" r="1.1" fill="#7d6c62"/><circle cx="7.4" cy="11.4" r="0.9" fill="#7d6c62"/>',
  blast: '<path d="M8 0.5l1.8 4 4-1.8-1.7 4.1 3.4 1.5-3.4 1.6 1.6 4-4-1.7L8 15.5l-1.7-3.3-4 1.7 1.6-4L0.5 8.3l3.4-1.5-1.7-4.1 4 1.8z" fill="#ff8a1f"/><circle cx="8" cy="8.2" r="2.4" fill="#ffe27a"/>',
};

export interface KillLine {
  /** Who gets the kill. Null if nobody does. */
  killer: Unit | null;
  victim: Unit;
  symbol: keyof typeof SYMBOLS;
  /** It is about the player's own team. */
  mine: boolean;
}

/** What to tell about an event. Null for all but the death of a player. */
export function killLine(event: SimEvent, all: readonly Unit[], me: Unit): KillLine | null {
  if (event.type !== 'death') return null;
  const victim = all[event.unit];
  if (!victim.kind.player) return null;
  // Once the match is over nobody gets a kill any more, but someone did it.
  const by = event.killer ?? (event.by === undefined ? undefined : (all[event.by].owner ?? event.by));
  const killer = by === undefined || all[by].team === victim.team ? null : all[by];
  const symbol = event.cause ?? (killer ? 'swords' : 'blast');
  return { killer, victim, symbol, mine: victim.team === me.team || killer?.team === me.team };
}

/** Who killed whom, at the top right: the last few, the newest first. It never says where. */
export class KillFeed {
  private readonly el = document.createElement('div');
  /** The newest first. */
  private readonly lines: { el: HTMLElement; left: number }[] = [];

  constructor(parent: HTMLElement) {
    this.el.className = 'kill-feed';
    parent.append(this.el);
  }

  clear(): void {
    this.lines.length = 0;
    this.el.replaceChildren();
  }

  /** @param events of this frame, null where no match is shown. @param names by unit id, of players only */
  update(events: readonly SimEvent[] | null, all: readonly Unit[], me: Unit, names: readonly string[], dt: number): void {
    if (!events) {
      if (this.lines.length) this.clear();
      return;
    }
    for (const line of this.lines) line.left -= dt;
    for (const e of events) {
      const line = killLine(e, all, me);
      if (!line) continue;
      const el = this.draw(line, me, names);
      this.el.prepend(el);
      this.lines.unshift({ el, left: STAYS });
    }
    while (this.lines.length && (this.lines.length > MOST || this.lines[this.lines.length - 1].left <= 0)) this.lines.pop()!.el.remove();
  }

  private draw({ killer, victim, symbol, mine }: KillLine, me: Unit, names: readonly string[]): HTMLElement {
    const el = document.createElement('div');
    el.className = mine ? 'kill mine' : 'kill';
    if (killer) this.addPlayer(el, killer, me, names);
    el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 16 16">${SYMBOLS[symbol]}</svg>`);
    this.addPlayer(el, victim, me, names);
    return el;
  }

  private addPlayer(el: HTMLElement, unit: Unit, me: Unit, names: readonly string[]): void {
    const face = document.createElement('i');
    face.style.backgroundImage = `var(--face-${keyOf(unit)})`;
    const name = document.createElement('b');
    const color = new THREE.Color(teamColor(unit.team, me.team));
    face.style.borderColor = `#${color.getHexString()}`;
    name.style.color = `#${color.lerp(WHITE, LIGHTER).getHexString()}`;
    name.textContent = names[unit.id];
    el.append(face, name);
  }
}
