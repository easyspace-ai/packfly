/**
 * AP214 faceted STEP export (MANIFOLD_SOLID_BREP + CLOSED_SHELL +
 * ADVANCED_FACE on PLANE surfaces).
 *
 * IMPORTANT: this is a faceted (planar-face) representation built from
 * axis-aligned boxes. It is NOT a true B-rep of the enclosure: no fillets,
 * no sheet-metal bends, no cutout holes. It is meant for customer review /
 * space-claim checking in CAD, not for direct manufacturing.
 * Units: mm, Y-up coordinates as in the scene.
 */

export interface StepBox {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
}

export interface StepPart {
  name: string;
  boxes: StepBox[];
}

type Vec3 = [number, number, number];

class StepWriter {
  private lines: string[] = [];
  private nextId = 1;

  add(entity: string): number {
    const id = this.nextId++;
    this.lines.push(`#${id}=${entity};`);
    return id;
  }

  body(): string {
    return this.lines.join('\n');
  }
}

function num(v: number): string {
  const x = Math.abs(v) < 0.0000005 ? 0 : v;
  // STEP reals must contain a decimal point.
  return x.toFixed(6);
}

function esc(s: string): string {
  return s.replace(/'/g, "''").replace(/[^\x20-\x7e]/g, '_');
}

function boxBrep(sw: StepWriter, name: string, box: StepBox): number {
  const x0 = box.cx - box.w / 2;
  const x1 = box.cx + box.w / 2;
  const y0 = box.cy - box.h / 2;
  const y1 = box.cy + box.h / 2;
  const z0 = box.cz - box.d / 2;
  const z1 = box.cz + box.d / 2;
  // 8 corners, index bits: x=1, y=2, z=4 (1 = max side)
  const corners: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    corners.push([i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  }
  const pointIds = corners.map((c) =>
    sw.add(`CARTESIAN_POINT('',(${num(c[0])},${num(c[1])},${num(c[2])}))`),
  );
  const vertexIds = pointIds.map((p) => sw.add(`VERTEX_POINT('',#${p})`));

  const edgeCache = new Map<string, number>();
  const edgeCurve = (a: number, b: number): { id: number; forward: boolean } => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    const existing = edgeCache.get(key);
    if (existing !== undefined) return { id: existing, forward: a < b };
    const [p, q] = a < b ? [corners[a], corners[b]] : [corners[b], corners[a]];
    const dir: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const dirId = sw.add(
      `DIRECTION('',(${num(dir[0] / len)},${num(dir[1] / len)},${num(dir[2] / len)}))`,
    );
    const vecId = sw.add(`VECTOR('',#${dirId},${num(len)})`);
    const lineId = sw.add(`LINE('',#${pointIds[a < b ? a : b]},#${vecId})`);
    const id = sw.add(
      `EDGE_CURVE('',#${vertexIds[a < b ? a : b]},#${vertexIds[a < b ? b : a]},#${lineId},.T.)`,
    );
    edgeCache.set(key, id);
    return { id, forward: a < b };
  };

  // Faces: corner loops counter-clockwise seen from outside + outward normal.
  const faces: Array<{ loop: number[]; normal: Vec3; ref: Vec3 }> = [
    { loop: [1, 3, 7, 5], normal: [1, 0, 0], ref: [0, 1, 0] }, // +X
    { loop: [4, 6, 2, 0], normal: [-1, 0, 0], ref: [0, 1, 0] }, // -X
    { loop: [2, 6, 7, 3], normal: [0, 1, 0], ref: [1, 0, 0] }, // +Y
    { loop: [4, 0, 1, 5], normal: [0, -1, 0], ref: [1, 0, 0] }, // -Y
    { loop: [4, 5, 7, 6], normal: [0, 0, 1], ref: [1, 0, 0] }, // +Z
    { loop: [1, 0, 2, 3], normal: [0, 0, -1], ref: [1, 0, 0] }, // -Z
  ];

  const faceIds: number[] = [];
  for (const face of faces) {
    const oriented: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = face.loop[i];
      const b = face.loop[(i + 1) % 4];
      const edge = edgeCurve(a, b);
      oriented.push(
        sw.add(`ORIENTED_EDGE('',*,*,#${edge.id},${edge.forward ? '.T.' : '.F.'})`),
      );
    }
    const loopId = sw.add(`EDGE_LOOP('',(${oriented.map((id) => `#${id}`).join(',')}))`);
    const boundId = sw.add(`FACE_OUTER_BOUND('',#${loopId},.T.)`);
    const originId = pointIds[face.loop[0]];
    const normalId = sw.add(
      `DIRECTION('',(${num(face.normal[0])},${num(face.normal[1])},${num(face.normal[2])}))`,
    );
    const refId = sw.add(
      `DIRECTION('',(${num(face.ref[0])},${num(face.ref[1])},${num(face.ref[2])}))`,
    );
    const axisId = sw.add(`AXIS2_PLACEMENT_3D('',#${originId},#${normalId},#${refId})`);
    const planeId = sw.add(`PLANE('',#${axisId})`);
    faceIds.push(sw.add(`ADVANCED_FACE('',(#${boundId}),#${planeId},.T.)`));
  }

  const shellId = sw.add(`CLOSED_SHELL('',(${faceIds.map((id) => `#${id}`).join(',')}))`);
  return sw.add(`MANIFOLD_SOLID_BREP('${esc(name)}',#${shellId})`);
}

export function buildStepFaceted(parts: StepPart[]): string {
  const sw = new StepWriter();

  // Units / context scaffolding (mm, radian, steradian).
  const lengthUnit = sw.add('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angleUnit = sw.add('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidUnit = sw.add('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = sw.add(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.010000),#${lengthUnit},'DISTANCE_ACCURACY_VALUE','Maximum Tolerance')`,
  );
  const context = sw.add(
    `( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${lengthUnit},#${angleUnit},#${solidUnit})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`,
  );
  const origin = sw.add("CARTESIAN_POINT('',(0.000000,0.000000,0.000000))");
  const zDir = sw.add("DIRECTION('',(0.000000,0.000000,1.000000))");
  const xDir = sw.add("DIRECTION('',(1.000000,0.000000,0.000000))");
  const globalAxis = sw.add(`AXIS2_PLACEMENT_3D('',#${origin},#${zDir},#${xDir})`);

  // Geometry: one MANIFOLD_SOLID_BREP per box.
  const brepIds: number[] = [];
  for (const part of parts) {
    part.boxes.forEach((box, i) => {
      const name = part.boxes.length > 1 ? `${part.name}_${i + 1}` : part.name;
      brepIds.push(boxBrep(sw, name, box));
    });
  }

  // Product structure so CAD importers pick the solids up.
  const appContext = sw.add("APPLICATION_CONTEXT('mechanical design')");
  sw.add(
    `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${appContext})`,
  );
  const productContext = sw.add(`PRODUCT_CONTEXT('',#${appContext},'mechanical')`);
  const product = sw.add(`PRODUCT('OpenPack','OpenPack faceted export','',(#${productContext}))`);
  const formation = sw.add(`PRODUCT_DEFINITION_FORMATION('','',#${product})`);
  const defContext = sw.add(`PRODUCT_DEFINITION_CONTEXT('part definition',#${appContext},'design')`);
  const definition = sw.add(`PRODUCT_DEFINITION('design','',#${formation},#${defContext})`);
  const defShape = sw.add(`PRODUCT_DEFINITION_SHAPE('','',#${definition})`);
  const items = [...brepIds, globalAxis].map((id) => `#${id}`).join(',');
  const representation = sw.add(
    `ADVANCED_BREP_SHAPE_REPRESENTATION('',(${items}),#${context})`,
  );
  sw.add(`SHAPE_DEFINITION_REPRESENTATION(#${defShape},#${representation})`);

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('OpenPack faceted STEP export - planar faces from boxes, NOT a true B-rep: no fillets, bends or cutout holes. For customer review / space claim only.'),'2;1');",
    "FILE_NAME('openpack-faceted.step','2026-01-01T00:00:00',('OpenPack'),('PackFly'),'','','');",
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
  ].join('\n');

  return `${header}\n${sw.body()}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
