// Every camera and quality value in one place.

/** Framed for landscape phones, 16:9 to 20:9. */
export const CAMERA = {
  fov: 38,
  tiltDeg: 55,
  /** Distance to the point it looks at. Bigger is more zoomed out. */
  distance: 25.5,
  followRate: 7,
  /** How far the view shifts towards the aim at most, in world units. */
  lookAhead: { x: 2.2, z: 1.8 },
  /** The view centre stays this far from the near and far arena edges, so little outside shows. */
  edgeNear: 8,
  edgeFar: 10,
  /** Free space kept beside a unit standing at the arena's side edge. */
  sideMargin: 1,
};

export interface Quality {
  maxPixelRatio: number;
  shadowMapSize: number;
}
export const QUALITY: Record<'phone' | 'desktop', Quality> = {
  phone: { maxPixelRatio: 1.75, shadowMapSize: 1024 },
  desktop: { maxPixelRatio: 2, shadowMapSize: 2048 },
};
