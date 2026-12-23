// The text on a champion card, written from the champion's data so that it is always right.
import type { BasicAttack, SkillDef, StatusEffect, StatusKind, UnitDef } from '../data/types';

const percent = (share = 0) => `${Math.round(share * 100)}%`;
/** 1 becomes "1.0", so that a column of numbers looks the same. */
const decimal = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const STATUS_TEXT: Record<StatusKind, (status: StatusEffect) => string> = {
  spawnShield: () => 'immune after a spawn',
  stun: ({ time }) => `stuns ${time} s`,
  root: ({ time }) => `roots ${time} s`,
  sleep: ({ time }) => `puts to sleep ${time} s`,
  poison: ({ amount }) => `poison ${amount} dmg/s`,
  heal: ({ amount }) => `heals ${amount} HP/s`,
  shield: ({ amount }) => (amount === 1 ? 'immune to damage' : `blocks ${percent(amount)} damage`),
  slow: ({ amount }) => `-${percent(amount)} speed`,
  haste: ({ amount }) => `+${percent(amount)} speed`,
  strength: ({ amount }) => `+${percent(amount)} damage`,
  reload: ({ amount }) => `+${percent(amount)} reload speed`,
  breaker: () => 'breaks rocks and bushes',
  frenzy: ({ amount, low }) => `+${percent(amount)} speed and attack speed${low ? ` (+${percent(low.amount)} below ${percent(low.below)} HP)` : ''}`,
};
/** These already say how long they last. */
const TIMED: readonly StatusKind[] = ['stun', 'root', 'sleep'];

/** If several statuses last equally long, they share one time at the end. */
function statusTexts(statuses: readonly StatusEffect[]): string[] {
  const open = statuses.filter((s) => !TIMED.includes(s.kind));
  const shared = open.length > 1 && open.every((s) => s.time === open[0].time);
  const texts = statuses.map((s) => STATUS_TEXT[s.kind](s) + (shared || !open.includes(s) ? '' : ` for ${s.time} s`));
  return shared ? [...texts, `${open[0].time} s`] : texts;
}

function effectTexts({ icon, effect }: SkillDef): string[] {
  switch (effect.kind) {
    case 'shot': {
      const { pierce, damage, onHit } = effect.shot;
      return [`${pierce ? 'piercing ' : ''}${icon}`, `${damage} dmg`, ...statusTexts(onHit ? [onHit] : [])];
    }
    case 'self':
      return statusTexts(effect.statuses);
    case 'summon':
      return [effect.count > 1 ? `raises ${effect.count} skeletons` : 'raises a skeleton', `up to ${effect.most}`];
    case 'trap':
      return [`trap, up to ${effect.most}`, `${effect.damage} dmg`, ...statusTexts(effect.statuses)];
    case 'area':
      return [`circle for ${effect.time} s`, `heals ${effect.heal} HP/s`, `enemies take ${effect.damage} dmg/s`];
  }
}

const specialText = (skill: SkillDef) => [...effectTexts(skill), `${skill.chargeHits} hits to charge`].join(', ');

function attackRate({ kind, ammo, cooldown }: BasicAttack): string {
  return ammo ? `${ammo.max} ${kind === 'melee' ? 'swings' : 'shots'}, ${decimal(ammo.rechargeTime)} s reload` : `1 hit / ${decimal(cooldown)} s`;
}

export interface ChampionCard {
  name: string;
  stats: [label: string, value: string][];
  special: string | null;
}

export function championCard({ name, hp, speed, basic, skill }: UnitDef): ChampionCard {
  return {
    name,
    stats: [
      ['HP', String(hp)],
      ['Speed', decimal(speed)],
      ['Damage', `${basic.damage} per hit`],
      ['Attack rate', attackRate(basic)],
      ['Range', decimal(basic.range)],
    ],
    special: skill ? specialText(skill) : null,
  };
}
