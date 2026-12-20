// New colours for a character, and parts of another one, such as a head. A character has to stay one
// mesh with one picture, so the pictures of both are painted side by side into a new one.
import * as THREE from 'three';
import type { Dye } from './manifest';

/** A picture with its dyes. The first dye that fits a colour counts. */
export interface Paint {
  map: THREE.Texture;
  dyes?: readonly Dye[];
}

/** Width and height of each picture in the new one. They are only soft fields of colour. */
const SIZE = 512;

/** All pictures side by side in one. */
export function paintTogether(paints: readonly Paint[]): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE * paints.length;
  canvas.height = SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  paints.forEach(({ map, dyes = [] }, i) => {
    context.drawImage(map.image as CanvasImageSource, i * SIZE, 0, SIZE, SIZE);
    if (!dyes.length) return;
    const picture = context.getImageData(i * SIZE, 0, SIZE, SIZE);
    dye(picture.data, dyes);
    context.putImageData(picture, i * SIZE, 0);
  });
  const [{ map }] = paints;
  const texture = new THREE.CanvasTexture(canvas);
  Object.assign(texture, { flipY: map.flipY, colorSpace: map.colorSpace, magFilter: map.magFilter, minFilter: map.minFilter });
  return texture;
}

function dye(data: Uint8ClampedArray, dyes: readonly Dye[]): void {
  // Plain numbers in and out: the limits of the dyes are those of the picture as a paint program shows it.
  const raw = THREE.LinearSRGBColorSpace;
  const color = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < data.length; i += 4) {
    color.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, raw).getHSL(hsl, raw);
    const hue = hsl.h * 360;
    const found = dyes.find((d) => (d.from <= d.to ? hue >= d.from && hue < d.to : hue >= d.from || hue < d.to) && hsl.s > d.strongerThan && hsl.l < (d.darkerThan ?? 2));
    if (!found) continue;
    const [times, plus, most] = found.light;
    color.setHSL(found.hue / 360, found.strength, Math.min(most, hsl.l * times + plus), raw);
    data[i] = color.r * 255;
    data[i + 1] = color.g * 255;
    data[i + 2] = color.b * 255;
  }
}

/** A copy of a geometry that looks for its colours in the nth of several pictures side by side. */
export function inPicture(geometry: THREE.BufferGeometry, nth: number, count: number): THREE.BufferGeometry {
  const copy = geometry.clone();
  const uv = copy.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + nth) / count);
  return copy;
}

/** A copy of a body part that moves with the same bones of another skeleton. All characters have the same bones, in another order. */
export function onSkeleton(part: THREE.SkinnedMesh, skeleton: THREE.Skeleton): THREE.BufferGeometry {
  const geometry = part.geometry.clone();
  const index = part.skeleton.bones.map((b) => skeleton.bones.findIndex((own) => own.name === b.name));
  const joints = geometry.getAttribute('skinIndex');
  for (let i = 0; i < joints.count; i++) {
    joints.setXYZW(i, index[joints.getX(i)], index[joints.getY(i)], index[joints.getZ(i)], index[joints.getW(i)]);
  }
  return geometry;
}
