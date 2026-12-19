import * as THREE from 'three';

/** Where the sun stands, seen from the middle of the arena. */
export const SUN_DIRECTION = new THREE.Vector3(-12, 26, 10);
export const SUN = { color: 0xffffff, intensity: 2 };
export const SKY = { color: 0xfff6e8, ground: 0x8f7f70, intensity: 1.7 };

const FLOOR = 0xe6cfa3;
const OUTSIDE = 0xa98f6b;
/** Pixels per world unit. Seen a bit enlarged, so the shadows get soft edges. */
const DETAIL = 40;
/** Ground painted around the arena. Beyond it the last pixel repeats. */
const MARGIN = 3;
/** Far enough to fill the screen at the arena's edges. */
const SIZE = 160;

/** Something that never moves and throws a shadow: one geometry in many places. */
export interface StaticShadow {
  geometry: THREE.BufferGeometry;
  places: THREE.InstancedMesh;
}

/**
 * The sand, with the shadows of the walls painted on it once. Those of rocks and bushes can go,
 * see coverShadows.ts. The live shadow map is then only needed for things that move.
 */
export function buildGround(halfWidth: number, halfDepth: number, shadows: readonly StaticShadow[]): THREE.Mesh {
  const halfX = halfWidth + MARGIN;
  const halfZ = halfDepth + MARGIN;
  const canvas = document.createElement('canvas');
  canvas.width = halfX * 2 * DETAIL;
  canvas.height = halfZ * 2 * DETAIL;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(DETAIL, DETAIL);
  ctx.translate(halfX, halfZ);
  ctx.fillStyle = style(OUTSIDE);
  ctx.fillRect(-halfX, -halfZ, halfX * 2, halfZ * 2);
  ctx.fillStyle = style(FLOOR);
  ctx.fillRect(-halfWidth, -halfDepth, halfWidth * 2, halfDepth * 2);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `#${shade().getHexString()}`;
  ctx.beginPath();
  for (const shadow of shadows) addShadow(ctx, shadow);
  ctx.fill();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // Lie the picture on the ground, centred, with its edges stretched to the horizon.
  map.repeat.set(SIZE / (halfX * 2), SIZE / (halfZ * 2));
  map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshLambertMaterial({ map }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  return ground;
}

const style = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** How much darker flat ground is without the sun. */
function shade(): THREE.Color {
  const sky = new THREE.Color(SKY.color).multiplyScalar(SKY.intensity);
  const sun = new THREE.Color(SUN.color).multiplyScalar(SUN.intensity * SUN_DIRECTION.clone().normalize().y);
  return new THREE.Color(sky.r / (sky.r + sun.r), sky.g / (sky.g + sun.g), sky.b / (sky.b + sun.b));
}

/** The sand in the shadow of something. */
export const SHADED_FLOOR = new THREE.Color(FLOOR).multiply(shade());

/** Adds the outline of every triangle that faces the sun, pushed down to the ground along its light. */
function addShadow(ctx: CanvasRenderingContext2D, { geometry, places }: StaticShadow): void {
  const { position } = geometry.attributes;
  const { index } = geometry;
  const corners = index?.count ?? position.count;
  const matrix = new THREE.Matrix4();
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < places.count; i++) {
    places.getMatrixAt(i, matrix);
    for (let c = 0; c < corners; c += 3) {
      p.forEach((v, k) => {
        v.fromBufferAttribute(position, index ? index.getX(c + k) : c + k).applyMatrix4(matrix);
        v.x -= (SUN_DIRECTION.x / SUN_DIRECTION.y) * v.y;
        v.z -= (SUN_DIRECTION.z / SUN_DIRECTION.y) * v.y;
      });
      const facesSun = (p[1].z - p[0].z) * (p[2].x - p[0].x) - (p[1].x - p[0].x) * (p[2].z - p[0].z) > 0;
      // All in one turning direction, so overlapping ones do not cut holes in each other.
      if (!facesSun) continue;
      ctx.moveTo(p[0].x, p[0].z);
      ctx.lineTo(p[1].x, p[1].z);
      ctx.lineTo(p[2].x, p[2].z);
      ctx.closePath();
    }
  }
}
