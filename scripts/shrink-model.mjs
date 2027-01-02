/**
 * Makes a glTF binary smaller without changing its shape or its nodes: drops texture coordinates that no material uses, stores normals in one
 * byte per axis, and rounds positions to a grid far finer than a pixel, so that the server can compress them. Running it again changes nothing.
 *
 *   node scripts/shrink-model.mjs public/design-models/airplane.glb
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const GRID = 2048; // steps per unit of the model; the plane is 3 units wide, so a step is a twentieth of a pixel at 300 pixels
const FLOAT = 5126, BYTE = 5120, SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, AXES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const file = process.argv[2];
if (!file) throw new Error('Which model? node scripts/shrink-model.mjs FILE.glb');
const input = readFileSync(file);
if (input.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file} is not a glTF binary.`);
const jsonLength = input.readUInt32LE(12);
const model = JSON.parse(input.toString('utf8', 20, 20 + jsonLength));
const binary = input.subarray(28 + jsonLength);
if (model.extensionsRequired?.includes('KHR_mesh_quantization')) { console.log(`${file} is small already.`); process.exit(); }
if (model.animations || model.skins || model.meshes.some(mesh => mesh.primitives.some(part => part.targets))) throw new Error('Only still models are supported.');

const textured = material => JSON.stringify(material ?? {}).includes('"index"');
const parts = model.meshes.flatMap(mesh => mesh.primitives);
for (const part of parts) if (!textured(model.materials?.[part.material])) for (const name of Object.keys(part.attributes)) if (name.startsWith('TEXCOORD')) delete part.attributes[name];
const normals = new Set(parts.map(part => part.attributes.NORMAL)), positions = new Set(parts.map(part => part.attributes.POSITION));

const chunks = [], accessors = [], views = [], moved = new Map();
let length = 0;
function keep(index) {
  if (index === undefined) return undefined;
  if (moved.has(index)) return moved.get(index);
  const { sparse, byteOffset = 0, bufferView, ...accessor } = model.accessors[index];
  const view = model.bufferViews[bufferView];
  const width = SIZE[accessor.componentType] * AXES[accessor.type];
  if (sparse || (view.byteStride ?? width) !== width) throw new Error('Interleaved or sparse data is not supported.');
  const start = (view.byteOffset ?? 0) + byteOffset;
  let data = Buffer.from(binary.subarray(start, start + accessor.count * width)), stride;
  const axes = [0, 1, 2];
  if (normals.has(index) && accessor.componentType === FLOAT) {
    const small = Buffer.alloc(accessor.count * 4); // vertex data is aligned to four bytes
    for (let row = 0; row < accessor.count; row++) for (const axis of axes) small.writeInt8(Math.round(data.readFloatLE(row * 12 + axis * 4) * 127), row * 4 + axis);
    data = small; stride = 4;
    Object.assign(accessor, { componentType: BYTE, normalized: true });
    delete accessor.min; delete accessor.max;
  } else if (positions.has(index) && accessor.componentType === FLOAT) {
    for (let at = 0; at < data.length; at += 4) data.writeFloatLE(Math.round(data.readFloatLE(at) * GRID) / GRID, at);
    const column = axis => Array.from({ length: accessor.count }, (_, row) => data.readFloatLE(row * 12 + axis * 4));
    const edge = pick => axes.map(axis => column(axis).reduce((a, b) => pick(a, b)));
    Object.assign(accessor, { min: edge(Math.min), max: edge(Math.max) });
  }
  views.push({ buffer: 0, byteOffset: length, byteLength: data.length, ...(stride ? { byteStride: stride } : {}), ...(view.target ? { target: view.target } : {}) });
  const padded = Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4)]);
  chunks.push(padded); length += padded.length;
  accessors.push({ ...accessor, bufferView: views.length - 1 });
  moved.set(index, accessors.length - 1);
  return accessors.length - 1;
}
// positions of all parts first, then normals, then faces: alike beside alike compresses better
for (const name of new Set(parts.flatMap(part => Object.keys(part.attributes)))) for (const part of parts) if (name in part.attributes) part.attributes[name] = keep(part.attributes[name]);
for (const part of parts) if (part.indices !== undefined) part.indices = keep(part.indices);

const quantized = new Set(['KHR_mesh_quantization']);
Object.assign(model, { accessors, bufferViews: views, buffers: [{ byteLength: length }],
  extensionsUsed: [...new Set([...model.extensionsUsed ?? [], ...quantized])], extensionsRequired: [...new Set([...model.extensionsRequired ?? [], ...quantized])] });
const text = Buffer.from(JSON.stringify(model)), json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, ' ')]);
const header = Buffer.alloc(20), middle = Buffer.alloc(8);
header.write('glTF', 0, 'latin1'); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + json.length + length, 8); header.writeUInt32LE(json.length, 12); header.write('JSON', 16, 'latin1');
middle.writeUInt32LE(length, 0); middle.write('BIN\0', 4, 'latin1');
const output = Buffer.concat([header, json, middle, ...chunks]);
writeFileSync(file, output);
const kb = bytes => `${Math.round(bytes / 1024)} KB`;
console.log(`${file}: ${kb(input.length)} (${kb(gzipSync(input).length)} compressed) -> ${kb(output.length)} (${kb(gzipSync(output).length)} compressed)`);
