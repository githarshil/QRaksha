/**
 * Optimizes raw qraksha-phone GLB with meshopt compression + WebP textures via gltf-transform.
 *
 * Usage:
 *   node apps/web/scripts/optimize-glb.mjs <input.glb> <output.glb>
 */

import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error("Usage: node optimize-glb.mjs <input.glb> <output.glb>");
  process.exit(1);
}

await MeshoptEncoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
  });
const doc = await io.read(path.resolve(inputPath));

await doc.transform(
  dedup(),
  prune({ keepLeaves: true }),
  weld({ tolerance: 0.0001 }),
  textureCompress({
    encoder: sharp,
    targetFormat: "webp",
    quality: 88,
    resize: [1024, 2048],
  }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" })
);

const outAbs = path.resolve(outputPath);
fs.mkdirSync(path.dirname(outAbs), { recursive: true });
await io.write(outAbs, doc);

const sizeBytes = fs.statSync(outAbs).size;
const nodeNames = doc
  .getRoot()
  .listNodes()
  .map((n) => n.getName())
  .filter(Boolean);

let triangles = 0;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const idx = prim.getIndices();
    const pos = prim.getAttribute("POSITION");
    if (idx) triangles += idx.getCount() / 3;
    else if (pos) triangles += pos.getCount() / 3;
  }
}

console.log(
  JSON.stringify(
    {
      output: outAbs,
      sizeBytes,
      sizeMB: Number((sizeBytes / (1024 * 1024)).toFixed(3)),
      triangles: Math.round(triangles),
      nodes: nodeNames,
    },
    null,
    2
  )
);
