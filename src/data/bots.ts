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
  /** Seconds between changes of direction while shooting. */
  strafeTime: [0.5, 1.3],
} as const;
