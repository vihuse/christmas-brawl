// Plays bot duels, Archer against Tank, and prints who wins.
//   npm run balance                        the values in src/data/champions.ts
//   npm run balance tank.hp=240            the same, plus a row with that one change
//   npm run balance tank.hp=240 tank.speed=5 duels=1000
//   npm run balance archer.skill.specialHitCharge=0
//   npm run balance tank.hp=240+tank.speed=5      both changes in one row
// Statuses count from 0, so a shield of 70% for 3 s is
//   npm run balance tank.skill.effect.statuses.0.amount=0.7+tank.skill.effect.statuses.0.time=3
// Every row starts from champions.ts, which is not touched.
import { OLD_CHARACTERS, PLANS } from '../src/data/bots';
import { CHAMPIONS } from '../src/data/champions';
import { arena01 } from '../src/data/maps/arena01';
import { parseMap } from '../src/sim/map';
import { Match } from '../src/sim/match';
import { STEP } from '../src/sim/world';

/** A duel that takes longer than this counts as unfinished. */
const MAX_SECONDS = 300;
/** What the numbers should look like. */
const TARGET = { wins: [40, 55], seconds: [15, 25] };

const map = parseMap(arena01);
// Only plain bots, without boxes or meteors, so that the numbers are about the champions.
// They have no plans either, so old numbers can still be compared.
PLANS.on = false;
Object.assign(OLD_CHARACTERS, { aggressive: 1, cautious: 0, ambusher: 0 });

function play(duels: number) {
  let wins = 0;
  let unfinished = 0;
  const seconds: number[] = [];
  for (let seed = 1; seconds.length + unfinished < duels; seed++) {
    const { world, step } = start(seed);
    const archer = world.units.find((u) => u.def === CHAMPIONS.archer);
    // Bots pick their champions at random, so about half of the duels are mirrors.
    if (!archer || world.units.every((u) => u.def === archer.def)) continue;
    let steps = 0;
    while (!world.over && steps * STEP < MAX_SECONDS) {
      step();
      steps++;
    }
    if (!world.over) {
      unfinished++;
      continue;
    }
    seconds.push(steps * STEP);
    if (world.resultFor(archer.team) === 'won') wins++;
  }
  seconds.sort((a, b) => a - b);
  const at = (share: number) => seconds[Math.floor(seconds.length * share)] ?? NaN;
  return { wins: (100 * wins) / duels, typical: at(0.5), short: at(0.1), long: at(0.9), unfinished };
}

function start(seed: number) {
  const match = new Match(map, { teams: [1, 1], boxes: false, champions: ['archer', 'tank'] }, [], seed);
  return { world: match.world, step: () => match.step(new Map()) };
}

/** Finds `tank.basic.damage` in the champions. */
function field(path: string): { owner: Record<string, number>; key: string } {
  const keys = path.split('.');
  const key = keys.pop()!;
  let owner: unknown = CHAMPIONS;
  for (const k of keys) owner = (owner as Record<string, unknown> | undefined)?.[k];
  if (typeof (owner as Record<string, unknown> | undefined)?.[key] !== 'number') throw new Error(`No number called "${path}" in champions.ts`);
  return { owner: owner as Record<string, number>, key };
}

function row(name: string, duels: number): void {
  const r = play(duels);
  const ok = (value: number, [min, max]: number[]) => value >= min && value <= max;
  const good = ok(r.wins, TARGET.wins) && ok(r.typical, TARGET.seconds);
  console.log(
    `| ${name.padEnd(34)} | ${`${r.wins.toFixed(0)}%`.padStart(11)} | ${`${r.typical.toFixed(0)} s`.padStart(12)} | ${`${r.short.toFixed(0)} to ${r.long.toFixed(0)} s`.padStart(11)} | ${(good ? 'yes' : 'no').padStart(9)} |` +
      (r.unfinished ? ` ${r.unfinished} unfinished` : ''),
  );
}

export function balance(args: readonly string[]): void {
  let duels = 200;
  const rows: { name: string; changes: { path: string; value: number }[] }[] = [];
  for (const arg of args) {
    const changes = arg.split('+').map((part) => {
      const [path, text] = part.split('=');
      const value = Number(text);
      if (!text || !Number.isFinite(value)) throw new Error(`"${part}" should look like tank.hp=240`);
      return { path, value };
    });
    if (changes[0].path === 'duels') duels = changes[0].value;
    else {
      changes.forEach(({ path }) => field(path));
      rows.push({ name: arg.replaceAll('skill.effect.statuses.', 'status.'), changes });
    }
  }
  console.log(`${duels} bot duels per row. Target: Archer wins ${TARGET.wins.join(' to ')}%, typical duel ${TARGET.seconds.join(' to ')} s.\n`);
  console.log(`| ${'Values'.padEnd(34)} | Archer wins | Typical duel | 8 out of 10 | On target |`);
  console.log(`|${'-'.repeat(36)}|${'-'.repeat(13)}|${'-'.repeat(14)}|${'-'.repeat(13)}|${'-'.repeat(11)}|`);
  row('champions.ts', duels);
  for (const { name, changes } of rows) {
    const undo = changes.map(({ path, value }) => {
      const { owner, key } = field(path);
      const old = owner[key];
      owner[key] = value;
      return () => (owner[key] = old);
    });
    row(name, duels);
    undo.reverse().forEach((back) => back());
  }
}
