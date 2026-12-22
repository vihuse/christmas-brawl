// Copies the animation clips that src/assets/manifest.ts names from the packs in assets_raw/ into
// one small file. The packs have hundreds of clips and a model in every file; the page would
// download it all. Nothing is changed in the clips themselves.
//
// Run `npm run copy-clips` after the manifest names a new clip. A test fails until then.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHARACTERS, ENEMIES, HELPERS, usedClips } from '../src/assets/manifest.ts';

const FROM = 'assets_raw/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium';
const TO = 'public/assets/animations';

interface Accessor { bufferView: number; byteOffset?: number; componentType: number; type: string; count: number }
interface Clip {
  name: string;
  samplers: { input: number; output: number; interpolation?: string }[];
  channels: { sampler: number; target: { node: number; path: string } }[];
}
interface Gltf {
  asset: unknown;
  scene: number;
  scenes: unknown[];
  nodes: { name: string; mesh?: number; skin?: number }[];
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  animations: Clip[];
}

const FLOAT = 5126;
const NUMBERS: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

function read(file: string): { json: Gltf; data: Buffer } {
  const glb = readFileSync(file);
  const length = glb.readUInt32LE(12);
  return { json: JSON.parse(glb.subarray(20, 20 + length).toString('utf8')), data: glb.subarray(28 + length) };
}

/** Pads to whole 4 bytes, as a GLB needs, and puts length and kind in front. */
function chunk(kind: string, data: Buffer, pad: number): Buffer {
  const body = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, pad)]);
  const head = Buffer.alloc(8);
  head.writeUInt32LE(body.length, 0);
  head.write(kind, 4, 'latin1');
  return Buffer.concat([head, body]);
}

const wanted = usedClips([...Object.values(CHARACTERS), ...Object.values(HELPERS), ...Object.values(ENEMIES)]);
const found = new Set<string>();
const accessors: Accessor[] = [];
const bufferViews: object[] = [];
const parts: Buffer[] = [];
const animations: Clip[] = [];
/** Many tracks share the same times, so each run of numbers is kept only once. */
const known = new Map<string, number>();
let size = 0;
let first: Gltf | null = null;
/** Bones of the output, by name: the files number them differently. */
const bones = new Map<string, number>();

for (const file of readdirSync(FROM).filter((f) => f.endsWith('.glb')).sort()) {
  const { json, data } = read(join(FROM, file));
  const clips = json.animations.filter((a) => wanted.has(a.name) && !found.has(a.name));
  if (!clips.length) continue;
  if (!first) {
    first = json;
    json.nodes.forEach(({ name }, i) => {
      if (bones.has(name)) throw new Error(`Two nodes are called ${name} in ${file}`);
      bones.set(name, i);
    });
  }
  const take = (index: number): number => {
    const { bufferView, byteOffset = 0, ...rest } = json.accessors[index];
    const view = json.bufferViews[bufferView];
    if (rest.componentType !== FLOAT || !NUMBERS[rest.type] || view.byteStride) throw new Error(`Unknown kind of numbers in ${file}`);
    const from = (view.byteOffset ?? 0) + byteOffset;
    const bytes = data.subarray(from, from + rest.count * NUMBERS[rest.type] * 4);
    const key = rest.type + bytes.toString('base64');
    const old = known.get(key);
    if (old !== undefined) return old;
    parts.push(bytes);
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length });
    size += bytes.length;
    accessors.push({ ...rest, bufferView: bufferViews.length - 1 });
    known.set(key, accessors.length - 1);
    return accessors.length - 1;
  };
  for (const { name, samplers, channels } of clips) {
    found.add(name);
    animations.push({
      name,
      samplers: samplers.map((s) => ({ ...s, input: take(s.input), output: take(s.output) })),
      channels: channels.map(({ sampler, target }) => {
        const node = bones.get(json.nodes[target.node].name);
        if (node === undefined) throw new Error(`${name} moves a bone that the other files do not have`);
        return { sampler, target: { ...target, node } };
      }),
    });
  }
}

const missing = [...wanted].filter((name) => !found.has(name));
if (!first || missing.length) throw new Error(`Not in ${FROM}: ${missing.join(', ')}`);

const json = {
  asset: first.asset,
  scene: first.scene,
  scenes: first.scenes,
  nodes: first.nodes.map(({ mesh: _mesh, skin: _skin, ...node }) => node),
  animations,
  accessors,
  bufferViews,
  buffers: [{ byteLength: size }],
};
const body = Buffer.concat([chunk('JSON', Buffer.from(JSON.stringify(json)), 0x20), chunk('BIN\0', Buffer.concat(parts), 0)]);
const head = Buffer.alloc(12);
head.write('glTF', 0, 'latin1');
head.writeUInt32LE(2, 4);
head.writeUInt32LE(12 + body.length, 8);
mkdirSync(TO, { recursive: true });
writeFileSync(join(TO, 'clips.glb'), Buffer.concat([head, body]));
console.log(`${animations.length} clips, ${Math.round((12 + body.length) / 1000)} kB`);
