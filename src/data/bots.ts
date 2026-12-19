/** What a bot is like. Each bot of a match gets one by chance. */
export type Character = 'normal' | 'cautious' | 'ambusher';

/** How often each one comes, compared to the others: 2 is twice as often as 1, and 0 is never. */
export const CHARACTERS: Record<Character, number> = { normal: 2, cautious: 1, ambusher: 1 };

/** Backs off early and comes back when it has healed. */
export const CAUTIOUS = {
  /** Backs off below this share of its HP, and comes back above this one. */
  lowHp: 0.5,
  healedAt: 0.85,
  /** Runs from a visible enemy for at most this long, then fights on. */
  retreatTime: 3,
};

/** Waits in a bush until someone comes near. */
export const AMBUSH = {
  /** Comes out when an enemy is this close. */
  distance: 6,
  /** Seconds in one bush before it goes to the next. */
  wait: [4, 10],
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
