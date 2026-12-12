// Geometry-only OBJ subset. Nothing can refer to an external URL, file or shader.
export const maxTriangles = 1600;
export function parseOBJ(text: string) {
  if (text.length > 512000) throw Error('OBJ limit: 500 KB.');
  const vertices: number[][] = [],
    triangles: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [op, ...values] = line.replace(/#.*/, '').trim().split(/\s+/);
    if (op === 'v') {
      const v = values.slice(0, 3).map(Number);
      if (v.length !== 3 || !v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6))
        throw Error('Invalid vertex.');
      vertices.push(v);
    } else if (op === 'f') {
      if (values.length < 3 || values.length > 64) throw Error('Invalid face.');
      const face = values.map((ref) => {
        const index = Number(ref.split('/')[0]);
        const vertex = vertices[index > 0 ? index - 1 : vertices.length + index];
        if (!Number.isInteger(index) || !vertex) throw Error('Unknown vertex.');
        return vertex;
      });
      for (let i = 2; i < face.length; i++) triangles.push(...face[0], ...face[i - 1], ...face[i]);
      if (triangles.length > 9 * maxTriangles) throw Error(`Mesh limit: ${maxTriangles} triangles.`);
    } else if (!['', 'vt', 'vn', 's', 'o', 'g', 'usemtl', 'mtllib'].includes(op))
      throw Error('Unsupported OBJ statement. Export just the mesh.');
  }
  if (!triangles.length) throw Error('No faces in this OBJ.');
  const min = [Infinity, Infinity, Infinity],
    max = min.map((n) => -n);
  triangles.forEach((n, i) => {
    const a = i % 3;
    min[a] = Math.min(min[a], n);
    max[a] = Math.max(max[a], n);
  });
  const extent = max.map((n, i) => n - min[i]);
  const largest = Math.max(...extent);
  if (largest < 1e-6) throw Error('Mesh has no dimensions.');
  return {
    vertices: triangles.map((n, i) => {
      const a = i % 3;
      return extent[a] ? +((n - min[a]) / extent[a] - 0.5).toFixed(5) : 0;
    }),
    size: extent.map((n) => Math.max(0.02, +((4 * n) / largest).toFixed(3))),
  };
}
export const wedgeVertices = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, -1, 1],
  [-1, -1, 1],
  [-1, 1, -1],
  [1, 1, -1],
];
export const wedge = [0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 1, 0, 3, 4, 1, 5, 2, 3, 2, 5, 3, 5, 4].flatMap((i) =>
  wedgeVertices[i].map((v) => v / 2),
);
