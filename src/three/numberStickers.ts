import * as THREE from 'three';
import { MM } from './geometry';
import {
  atlasLayout,
  atlasTile,
  type NumberStickerEntry,
} from '../utils/numberStickers';

/**
 * 电芯编号贴纸：纹理图集 + InstancedMesh，一次绘制全部编号。
 *
 * 修复两个老问题：
 * 1. 编号显示不全 —— 老实现逐支建贴图且贴纸 Y 在汇流排隐藏时算得比
 *    电芯顶盖还低，被顶盖圆盘埋住，只剩部分可见。现在贴纸层高度
 *    统一抬到汇流排顶面之上（见 PackViewport3D.updateLayerOffsets），
 *    且每支顶层电芯都有实例，极性用红/蓝环区分，不再与编号抢顶面。
 * 2. 旋转消失 —— 老贴纸是 FrontSide 单面圆片，视角转到低角度/背面
 *    就被背面剔除。现在 DoubleSide + 片元里按 gl_FrontFacing 翻转
 *    U 坐标，背面看到的数字也不是镜像的。
 */

function createAtlasTexture(entries: NumberStickerEntry[]): {
  texture: THREE.CanvasTexture;
  cols: number;
  rows: number;
} {
  const { cols, rows, tilePx } = atlasLayout(entries.length);
  const canvas = document.createElement('canvas');
  canvas.width = cols * tilePx;
  canvas.height = rows * tilePx;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  entries.forEach((entry, i) => {
    const { col, row } = atlasTile({ cols, rows, tilePx }, i);
    const cx = col * tilePx + tilePx / 2;
    const cy = row * tilePx + tilePx / 2;
    const r = tilePx * 0.46;

    // 黑底圆盘
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0a0f14';
    ctx.fill();

    // 极性环：红 = 正极朝上，蓝 = 负极朝上
    ctx.beginPath();
    ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(4, tilePx * 0.07);
    ctx.strokeStyle = entry.isPosUp ? '#e5484d' : '#3e8ef7';
    ctx.stroke();

    // 编号数字
    const text = String(entry.num);
    const fontSize =
      (text.length >= 3 ? 46 : text.length === 2 ? 56 : 62) * (tilePx / 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontSize}px "IBM Plex Mono", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 3);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, cols, rows };
}

/**
 * 构建编号贴纸实例网格。entries 为空或半径非法时返回 null。
 * 贴纸圆片躺在 XZ 平面（法线 +Y），位置由调用方所在的 numbersLayer 决定高度。
 */
export function buildNumberStickers(
  entries: NumberStickerEntry[],
  radiusWorld: number,
): THREE.InstancedMesh | null {
  if (entries.length === 0 || !(radiusWorld > 0)) return null;
  const { texture, cols, rows } = createAtlasTexture(entries);

  const geo = new THREE.CircleGeometry(radiusWorld, 28);
  geo.rotateX(-Math.PI / 2); // 法线 +Y；uv 保持单位方格映射

  const tileAttr = new Float32Array(entries.length * 2);
  entries.forEach((_, i) => {
    const { col, row } = atlasTile({ cols, rows, tilePx: 128 }, i);
    tileAttr[i * 2] = col;
    // 纹理 V 轴自下而上：图集第 0 行在画布顶部，对应 V 最高一格
    tileAttr[i * 2 + 1] = rows - 1 - row;
  });
  geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tileAttr, 2));

  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  mat.addEventListener('dispose', () => texture.dispose());
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTiles = { value: new THREE.Vector2(cols, rows) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aTile;\nvarying vec2 vTile;\nvarying vec2 vNumUv;',
      )
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvTile = aTile;\nvNumUv = uv;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec2 uTiles;\nvarying vec2 vTile;\nvarying vec2 vNumUv;',
      )
      .replace(
        '#include <map_fragment>',
        [
          '#ifdef USE_MAP',
          '  vec2 numUv = vNumUv;',
          '  if (!gl_FrontFacing) numUv.x = 1.0 - numUv.x;',
          '  vec4 sampledDiffuseColor = texture2D(map, (vTile + numUv) / uTiles);',
          '  diffuseColor *= sampledDiffuseColor;',
          '#endif',
        ].join('\n'),
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, entries.length);
  const m = new THREE.Matrix4();
  entries.forEach((entry, i) => {
    m.makeTranslation(entry.xMm * MM, 0, entry.zMm * MM);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.renderOrder = 20; // 在汇流排之后绘制；深度测试仍保证遮挡关系正确
  mesh.frustumCulled = false;
  return mesh;
}
