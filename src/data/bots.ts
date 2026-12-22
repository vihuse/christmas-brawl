/** What a bot is like. Each bot of a match gets one by chance. */
export type Character = 'aggressive' | 'cautious' | 'ambusher' | 'loyal';

/** How often each one comes, compared to the others: 2 is twice as often as 1, and 0 is never. A loyal one stays with its mate. */
export const CHARACTERS: Record<Character, number> = { aggressive: 3, cautious: 1, ambusher: 1, loyal: 1 };

/** A bot picks a plan (fight, retreat, hide, help a mate) and keeps it for a while. */
export const PLANS = {
  /** false: the bots of 2026-12-19, before they had plans, with their own characters. To compare. */
  on: true,
  /** Seconds it keeps a plan. Only a dead mate, its own HP getting low or an enemy that is almost dead changes it earlier. */
  keep: [3, 5],
  /** An enemy with this share of its HP or less is worth finishing, whatever the plan was. */
  almostDead: 0.2,
  /** Who counts for being outnumbered, and how close an almost dead enemy must be. */
  nearby: 12,
  /** Runs at most this long from an enemy that stays nearby, then fights on. Otherwise it waits until it has healed. */
  retreatTime: 7,
  /** Comes back with this share of its HP. */
  healedAt: 0.8,
  /** Does not run from the same fight again for this long. It may once the enemy it ran from is dead. */
  fightAgain: 20,
  /** One that decided to fight on although it is outnumbered does so for this long. */
  stand: 8,
  /** No enemy in sight for this long is no fight. */
  calm: 3,
  /** Waits in hiding for a dead mate at most this long. */
  hideTime: 12,
  /** Shoots back at an enemy this close while it runs. Unseen in a bush, only at one that nearly steps on it. */
  shootBack: 7,
  shootFromHiding: 4,
  /** Helps mates within this distance, if no enemy is closer to itself than ownFight. */
  helpDistance: 25,
  ownFight: 7,
  /** A loyal one walks to its mate from this far, up to this close. */
  stayWithin: 6,
  stayAt: 3.5,
};

/** Circles that heal. */
export const HEALING = {
  /**
   * A Healer uses hers where it is worth at least this much. Each member of her team in it counts as the share of the whole
   * healing that they need, up to 1, and each enemy in it as `enemy`. One that is low on HP counts `low` more.
   */
  worth: 0.8,
  enemy: 0.4,
  low: 0.5,
  /** Long matches make them use it less, or teams of Healers would play for ever: from `from` to `to`, in seconds, `worth` grows this many times. */
  tires: { from: 120, to: 300, times: 4 },
  /** With less than this share of its HP a bot goes into a circle of its team up to this far away, and fights on in there. */
  goBelow: 0.7,
  goWithin: 5,
  /** A melee bot with more than this share of its HP follows an enemy into the enemy's circle. Otherwise it stays out. */
  bravedAbove: 0.4,
};

/** What bots do about traps. They see those of enemies only while they are being put, like a player, and then forget them. */
export const TRAPS = {
  /** How often it notices one that it sees, and walks around it. A player would not always do so either. */
  notices: 0.4,
  /** It puts one while an enemy player is this close, but not this close to another one of its team. */
  within: 7,
  /** Where: this share of the way to that enemy, as far as it reaches. While it runs away at its own feet. */
  ahead: 0.5,
  apart: 2,
};

/** Nobody in sight: what it looks for. Low on HP it does not, because attacking would stop its healing. */
export const HUNT = {
  /** With this share of its HP, or with more friends than enemies nearby, it goes after whom it last saw before it fetches a box. */
  goodHp: 0.6,
  /** Does not look into the same bush again for this many seconds, if there is another one. */
  again: 25,
  /** Goes to a near bush rather than a far one, but not always: this many units are up to chance. */
  chance: 8,
  /** How often it attacks into a bush before it goes in: a warrior swings, a shooter shoots from a distance. */
  probe: 0.6,
  /** The same for a bush into which it saw someone go. */
  probeSeen: 0.85,
  /** Shooters do it from at least this far. */
  probeFrom: 4,
};

/**
 * What a bot does when it is hurt or outnumbered. It picks one by chance: 4 comes twice as often as 2. What is not there
 * counts 0, and what is far away counts less. Every few seconds it may pick again, but only if an enemy is in sight.
 * - bush: hides in one
 * - cover: goes behind a rock where no enemy in sight can hit it, and around it as they move
 * - open: stays out of reach and keeps dodging
 * - bait: keeps its distance, dodges and shoots back
 * - fight: stays and fights anyway
 * - heal: takes a heal, or breaks a box if no enemy is near
 * - mate: goes to a living mate. Only when it is outnumbered
 */
export type Choice = 'bush' | 'cover' | 'open' | 'bait' | 'fight' | 'heal' | 'mate';

export const ODDS: Record<'melee' | 'ranged', Record<Choice, number>> = {
  melee: { bush: 3, cover: 2, open: 1, bait: 0.3, fight: 3, heal: 5, mate: 2 },
  ranged: { bush: 2, cover: 3, open: 1.5, bait: 3, fight: 1.5, heal: 5, mate: 2 },
};

/** Each character multiplies some of them. */
export const CHARACTER_ODDS: Record<Character, Partial<Record<Choice, number>>> = {
  aggressive: { fight: 2, bait: 1.5 },
  cautious: { fight: 0.3, cover: 1.5, bush: 1.5 },
  ambusher: { bush: 3 },
  loyal: { mate: 3, fight: 1.5 },
};

/** What changes when there may be more enemies than friends around: one that is not hurt, but alone. */
export const ALONE_ODDS: Record<'melee' | 'ranged', Partial<Record<Choice, number>>> = {
  melee: { fight: 0.3, mate: 4 },
  ranged: { fight: 0.6, mate: 2.5 },
};

/** Every bot is a little different: each of these is multiplied by a number between the two, its own for the whole match. */
export const NATURE = {
  /** The share of its HP at which it retreats. */
  lowHp: [0.7, 1.4],
  /** How long it stays away: seconds, and how much it heals before it comes back. */
  patience: [0.6, 1.15],
  /** How likely it is to fight on or to bait. */
  brave: [0.4, 2],
} as const;

/** While it retreats or hides it keeps moving from place to place. */
export const ESCAPE = {
  /** A place this far away counts half as much as one beside it. */
  half: 8,
  /** It picks again every few seconds. From the second time on, to fight on is this much less likely, or everyone would in the end. */
  secondThoughts: 0.3,
  /** With almost no HP left it fights on or baits this much less often than right below its limit. */
  scared: 0.3,
  /** Long matches make everyone braver: from `from` to `to`, in seconds, the odds to fight on grow up to this many times. */
  braver: { from: 60, to: 180, times: 12 },
  /** Seconds it may stop in a bush, if no enemy is nearby. */
  stop: [0.4, 1.2],
  /** It runs in a zigzag while a shooter can hit it: this many degrees to each side. */
  weave: 30,
};

/** What bots do about helpers such as skeletons. How much each kind counts is in `helpers.ts`. */
export const HELPERS = {
  /** Closer than this a skeleton is in the way, and they hit it. Otherwise they go for players, if they see one. */
  near: 3,
  /** Of two that are near, they take the player, unless a skeleton is this much closer. */
  closer: 1.5,
  /** Up to this much more in helpers around is nothing to hide from: three skeletons of one player. */
  ignored: 0.3,
};

/** How bots play together, in teams only. They know who is alive, as everyone does, and where their team last saw each enemy. */
export const TEAM = {
  /**
   * An enemy that is alive and not near, but could be in a moment, counts as this much of an enemy nearby. With one in
   * sight and one that may come, 0.7 makes 1.7 against 1: not a fair duel.
   */
  unseen: { melee: 0.7, ranged: 0.45 },
  /** The same while a mate is near. */
  unseenTogether: 0.3,
  /** Units per second that an enemy may come closer, since it was last seen and for the next `soon` seconds. */
  enemySpeed: 4,
  soon: 2,
  /** How often one that is alone, with nobody in sight, goes to its mate before it looks for a fight. */
  regroup: { melee: 0.8, ranged: 0.55 },
  /** How often one whose mates are all dead waits for them, if the enemies may be more. Otherwise it goes on alone. */
  wait: { melee: 0.8, ranged: 0.6 },
  /** Each character multiplies both. */
  character: { aggressive: 0.9, cautious: 1.2, ambusher: 0.8, loyal: 1.25 } satisfies Record<Character, number>,
  /** It is together with a mate this close. A mate further than `help` is too far to help in a fight, so then it is alone. */
  close: 7,
  help: 11,
  /** While they look for enemies, each unit of distance between a bush and the nearest mate counts as this much more way. */
  together: 0.6,
};

/** How a shooter keeps a warrior away. Shares are of its own range. Against other shooters none of this counts. */
export const KITE = {
  /** It likes to stand this far from him: somewhere between the two, its own for the whole match. */
  stand: [0.85, 1],
  /** Closer than this it backs off, still shooting. */
  backAt: [0.7, 0.9],
  /** It looks this many seconds ahead, at how fast the two come closer: turning around takes time. */
  ahead: 0.6,
  /** How often it does so at all, by character. Otherwise it fights as against everyone. It decides again after some seconds. */
  odds: { aggressive: 0.85, cautious: 1, ambusher: 0.9, loyal: 0.9 } satisfies Record<Character, number>,
  keep: [4, 7],
  /** It looks for a place to go to within this distance, and again after so many seconds. */
  look: 8,
  again: 0.8,
  /** What makes a place better, in units of the lead that it has on him there: a rock in between, a mate beside it, and up to so much by chance. */
  rock: 1.5,
  mate: 2,
  chance: 2,
  /** Worse by this much if the way there is not straight. */
  detour: 3,
  /** Places this close to the edge of the map are worse, because he corners it there. */
  edge: 5,
  /** With no way out it stands and fights for this long. */
  cornered: 1.5,
  /** After this long without an attack it stops backing off until it has attacked. */
  quiet: 2,
  /** How often it saves a special that stuns for a warrior who gets this close, in units. */
  saveStun: 0.8,
  stunWithin: 5,
} as const;

/**
 * A mate is dead and an enemy team has more players left: a bot keeps its distance until the mate is back. It shoots at whoever
 * is in its range meanwhile. The first number is for teams of 2, the second for teams of 3, where it takes longer.
 */
export const HOLD = {
  /** How often, by chance. It decides once after each death. Otherwise it goes on as usual. */
  odds: { 2: 0.75, 3: 0.95 },
  /** Each character multiplies that. */
  character: { aggressive: 0.9, cautious: 1.2, ambusher: 1, loyal: 1 } satisfies Record<Character, number>,
  /** Long matches make it rarer, or some 3 v 3 would last ten minutes: from `from` to `to`, in seconds, down to never. */
  tires: { from: 60, to: 180 },
  /** It lets no enemy come closer than this, if it can. A shooter reaches about 9. */
  away: { 2: 9, 3: 11 },
  /** It only moves around those that are at most this much further away. From others it hides. */
  notice: 3,
};

/** Melee bots look for a way past rocks and bushes to a shooter. */
export const FLANK = {
  /** At most this much longer than the straight way. */
  longer: 1.35,
  /** Takes it only if the enemy sees this share less of it. */
  hidden: 0.35,
  /** Closer than this it goes straight in. */
  straightIn: 5,
  /** Seconds between looking for a way. */
  every: 3,
};

/** The characters when PLANS.on is false. */
export const OLD_CHARACTERS: Record<Character, number> = { aggressive: 2, cautious: 1, ambusher: 1, loyal: 0 };

/** Backs off early and comes back when it has healed. */
export const CAUTIOUS = {
  /** Backs off below this share of its HP. Without plans it comes back above this one. */
  lowHp: 0.5,
  healedAt: 0.85,
  /** Only without plans: runs from a visible enemy for at most this long, then fights on. */
  retreatTime: 3,
};

/** Waits in a bush until someone comes near. */
export const AMBUSH = {
  /** Comes out when an enemy is this close. */
  distance: 6,
  /** Seconds in one bush before it goes to the next. */
  wait: [4, 10],
  /** It moves about in its bush and stops for this long in between, if it sees nobody. */
  stop: [0.5, 1.5],
} as const;

/** How good the bots are. Change these to make them easier or harder. */
export const BOT = {
  /** Seconds between an enemy coming into view and the first attack. */
  reaction: 0.35,
  /** Aims up to this many degrees off. */
  aimError: 9,
  /** Share of a moving target's path it aims ahead: 0 aims at where it is now. */
  lead: 0.7,
  /** Random wait between attacks, on top of the weapon's own cooldown. */
  attackGap: [0.15, 0.6],
  /** Shooters like to stand at this share of their range, and back off when low on HP. */
  shootFrom: 0.65,
  shootFromWhenLow: 0.92,
  lowHp: 0.3,
  /** Skills that hit enemies are used within this share of their range. */
  skillRange: 0.8,
  /** A shield goes up if the bot lost HP this recently. */
  hurtTime: 0.5,
  /** Melee bots also use a skill on themselves to close in on a target within this distance. */
  closeGap: 8,
  /** Seconds between changes of direction while shooting. */
  strafeTime: [0.5, 1.3],
  /** Seconds it stays with a new direction, and the least if a rock is in the way. */
  keepDirection: 0.3,
  keepBlocked: 0.15,
  /** Fastest it changes direction, degrees per second. */
  turnSpeed: 720,
  /** Seconds between searches for a path: 0.2 is 5 per second. */
  repathTime: 0.2,
  /** Goes for boxes and what they drop within this distance when no enemy is in sight. */
  boxDistance: 14,
  /** When low on HP, goes for a heal within this distance also in a fight, if the enemy is further from it. */
  healDistance: 8,
} as const;
