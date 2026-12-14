// What each kind of skill does when it goes off. One function per kind; the
// numbers come from the champion's data.
import type { Shot, SkillEffect, StatusEffect } from '../data/types';
import type { Vec2 } from './collision';
import type { Unit } from './unit';

/** What skills may do to the world. */
export interface SkillApi {
  fire(from: Unit, shot: Shot, dir: Vec2): void;
  applyStatus(target: Unit, status: StatusEffect): void;
}

const EFFECTS: { [K in SkillEffect['kind']]: (effect: Extract<SkillEffect, { kind: K }>, unit: Unit, api: SkillApi) => void } = {
  shot: (effect, unit, api) => api.fire(unit, effect.shot, unit.skillDir),
  self: (effect, unit, api) => effect.statuses.forEach((s) => api.applyStatus(unit, s)),
};

export function castSkill(unit: Unit, api: SkillApi): void {
  const effect = unit.def.skill?.effect;
  if (!effect) return;
  (EFFECTS[effect.kind] as (e: SkillEffect, u: Unit, a: SkillApi) => void)(effect, unit, api);
}
