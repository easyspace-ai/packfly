import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EnclosureComponentType, PackStats } from '../types/pack';
import { buildEnclosureComponentGroup, createSocScreenTexture } from './componentMeshes';

/**
 * 组件选型缩略图：共享一个离屏小 renderer，逐个把变体模型渲染成 dataURL 缓存。
 * 懒生成（调用方用 requestIdleCallback 分批），失败返回 null 回退规格卡片。
 * 尺寸 192×144，深色底、统一机位（右上前方 3/4 视角）与光照。
 */

const W = 192;
const H = 144;
const cache = new Map<string, string | null>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let socTex: THREE.CanvasTexture | null = null;
let failed = false;

const DUMMY_STATS = {
  seriesCount: 16,
  avgParallel: 2,
  nominalVoltage: 51.2,
  capacityAh: 100,
  energyKwh: 5.12,
} as PackStats;

function ensureRenderer(): boolean {
  if (failed) return false;
  if (renderer) return true;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(W, H);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b2430);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.7;
    const key = new THREE.DirectionalLight(0xfff2e0, 2.4);
    key.position.set(2.5, 3.5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.9);
    rim.position.set(-3, 1.5, -2);
    scene.add(rim);
    camera = new THREE.PerspectiveCamera(36, W / H, 0.01, 50);
    socTex = createSocScreenTexture(DUMMY_STATS);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (m && !m.userData.shared) m.dispose();
    });
  });
}

/** 同步生成（已缓存则直接返回）；失败返回 null。调用方负责懒调度。 */
export function getComponentThumbnail(
  type: EnclosureComponentType,
  variantId?: string,
): string | null {
  const key = `${type}:${variantId ?? ''}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  if (!ensureRenderer() || !renderer || !scene || !camera) {
    cache.set(key, null);
    return null;
  }
  try {
    const group = buildEnclosureComponentGroup(
      {
        id: `thumb_${key}`,
        type,
        face: 'front',
        u: 0,
        v: 0,
        rotDeg: 0,
        variantId,
      },
      socTex,
      'ok',
      false,
      DUMMY_STATS,
    );
    // 隐藏内部纵深包络盒（半透明后体），缩略图只看外形
    [...group.children].forEach((child) => {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (mesh.isMesh && mat?.transparent && child.position.z < -0.01) {
        group.remove(child);
        mesh.geometry?.dispose();
        if (!mat.userData.shared) mat.dispose();
      }
    });
    // 贴标是平面，机位放正一些；其余 3/4 视角
    const bbox = new THREE.Box3().setFromObject(group);
    const center = bbox.getCenter(new THREE.Vector3());
    const sphere = bbox.getBoundingSphere(new THREE.Sphere());
    const dir =
      type === 'label'
        ? new THREE.Vector3(0.18, 0.22, 1).normalize()
        : new THREE.Vector3(0.62, 0.48, 1).normalize();
    const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.92;
    camera.position.copy(center).addScaledVector(dir, Math.max(dist, 0.4));
    camera.lookAt(center);
    scene.add(group);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    scene.remove(group);
    disposeGroup(group);
    cache.set(key, url);
    return url;
  } catch {
    cache.set(key, null);
    return null;
  }
}

export function hasComponentThumbnail(type: EnclosureComponentType, variantId?: string): boolean {
  return cache.has(`${type}:${variantId ?? ''}`);
}
