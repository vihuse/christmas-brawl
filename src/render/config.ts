// Every camera, shake and quality value in one place.

/** Framed for landscape phones, 16:9 to 20:9. */
export const CAMERA = {
  fov: 38,
  tiltDeg: 55,
  /** Distance to the point it looks at. Bigger is more zoomed out. */
  distance: 22.5,
  followRate: 7,
  /** Seconds to get to another unit: to a team mate after a death, and back. */
  changeTime: 0.3,
  /**
   * While a match counts down (`START` in src/data/rules.ts): it shows the middle of the map from `distance`, for `stays` seconds,
   * then glides to the player and is there `early` seconds before the fight.
   */
  start: { distance: 40, stays: 0.9, early: 0.4 },
  /** Seconds that the player sees their own body before that. */
  stayAtBody: 0.8,
  /** Who is out watches the others. Seconds that the view stays where they died, or where whom they watch did, and that it takes to whoever did it. */
  stayWhenOut: 1.5,
  glideTime: 1,
  /** Seconds that it waits for a player who went into a bush, before it goes to another. */
  stayAtBush: 3,
  /**
   * The end of a match, in seconds: everyone sees the last kill, if need be the camera goes there. Then it glides to a winner, who
   * is on the screen for a moment before the table comes.
   */
  finale: { lastKill: 1, glide: 0.9, winner: 1.1 },
  /** Mouse only: how far the view shifts towards the cursor at most, in world units. */
  lookAhead: { x: 2.2, z: 1.8 },
  /** The view centre stays this far from the near and far arena edges, so little outside shows. */
  edgeNear: 7,
  edgeFar: 9,
  /** Free space kept beside a unit standing at the arena's side edge. */
  sideMargin: 1,
  /** Touch only: thumbs and buttons cover the lower corners, so the player stays out of them. */
  touch: {
    /** The player is this far above the centre of the screen, in world units. */
    above: 1.8,
    /** As `edgeNear` above, but so small that the player never gets below the centre. */
    edgeNear: 2.8,
    /** As `edgeFar` and `sideMargin` above. Just enough that Judini at a wall sees every place for the middle of the circle: `camera.test.ts`. */
    edgeFar: 7.8,
    sideMargin: 4.5,
  },
};

/** While an attack or skill is being aimed, the camera shows its whole range. */
export const AIM_CAMERA = {
  /** Seconds to shift out, and to come back on release or cancel. */
  shiftTime: 0.25,
  /** The least it shifts towards the aim. It shifts further when the range needs it. */
  lean: { attack: 1.2, skill: 2.4 },
  /** Ground shown beyond the end of the range: one tile. */
  margin: 2,
  /** Space kept around the player. `top` covers the character's height. */
  playerSpace: { top: 2.4, bottom: 1, side: 1 },
  /** The screen that every range in champions.ts must fit on. */
  checkAspect: 20 / 9,
};

/** Screen shake when a heavy shot hits. */
export const SHAKE = { size: 0.28, time: 0.25 };
/** The picture stands still for this many seconds when a heavy shot hits, so it feels heavy. */
export const HIT_STOP = 0.05;
/** Hits further from the player than this do neither, in world units. */
export const IMPACT_RANGE = 16;

export interface Quality {
  maxPixelRatio: number;
  shadowMapSize: number;
  /** Dark lines around units and rocks. They draw the units once more. */
  outlines: boolean;
}
/** Only these can change during play without compiling new shaders, which stutters. */
export const QUALITY: Record<'phone' | 'desktop', Record<'low' | 'high', Quality>> = {
  phone: {
    high: { maxPixelRatio: 1.75, shadowMapSize: 1024, outlines: true },
    low: { maxPixelRatio: 1.25, shadowMapSize: 512, outlines: false },
  },
  desktop: {
    high: { maxPixelRatio: 2, shadowMapSize: 2048, outlines: true },
    low: { maxPixelRatio: 1, shadowMapSize: 512, outlines: false },
  },
};

/** On a phone, 'auto' goes to low after this many seconds of play below this frame rate. */
export const AUTO_QUALITY = { minFps: 50, seconds: 3 };
