// What each kind of skill does when it goes off. One function per kind; the
// numbers come from the champion's data.
import type { Shot, SkillEffect, StatusEffect } from '../data/types';
import type { Area } from './arena';
import type { Vec2 } from './collision';
import type { TrapEffect } from './traps';
import type { Unit } from './unit';

/** What skills may do to the world. */
export interface SkillApi {
  fire(from: Unit, shot: Shot, dir: Vec2): void;
  applyStatus(target: Unit, status: StatusEffect): void;
  mark(area: Omit<Area, 'id'>): void;
  /** Brings a helper of a unit, which has at most so many at a time. */
  summon(owner: Unit, most: number): void;
  /** Puts a trap at a spot, or the nearest free one. */
  setTrap(owner: Unit, at: Vec2, effect: TrapEffect): void;
  /** Hits every box and barrel that a circle touches. */
  hitCrates(by: Unit, at: Vec2, radius: number, hits: number): void;
}

const EFFECTS: { [K in SkillEffect['kind']]: (effect: Extract<SkillEffect, { kind: K }>, unit: Unit, api: SkillApi) => void } = {
  shot: (effect, unit, api) => api.fire(unit, effect.shot, unit.skillDir),
  self: (effect, unit, api) => effect.statuses.forEach((s) => api.applyStatus(unit, s)),
  summon: ({ count, most }, unit, api) => {
    for (let i = 0; i < count; i++) api.summon(unit, most);
  },
  trap: (effect, unit, api) => api.setTrap(unit, unit.skillAt, effect),
  area: ({ time, heal, damage, boxHits }, unit, api) => {
    const { aim } = unit.def.skill!;
    if (aim.kind !== 'circle') throw new Error(`The special of "${unit.def.name}" needs the aim 'circle'`);
    const field = { team: unit.team, heal, damage: damage * unit.status.power };
    api.mark({ kind: 'heal', ...unit.skillAt, radius: aim.radius, left: time, damage: 0, breaksCover: false, by: unit.id, field });
    api.hitCrates(unit, unit.skillAt, aim.radius, boxHits);
  },
};

export function castSkill(unit: Unit, api: SkillApi): void {
  const effect = unit.def.skill?.effect;
  if (!effect) return;
  (EFFECTS[effect.kind] as (e: SkillEffect, u: Unit, a: SkillApi) => void)(effect, unit, api);
}
