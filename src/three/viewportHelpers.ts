import * as THREE from 'three';
import { BusbarMaterialType, EnclosureFinish } from '../types/pack';

/** 检测软件渲染（SwiftShader/llvmpipe 等），用于性能与画质降级判断。 */
export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/** 释放一组对象的几何与非共享材质（shared 标记的材质由缓存持有，不释放）。 */
export function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m.userData?.shared) {
          m.dispose();
        }
      });
    }
  });
  group.clear();
}

export const BUSBAR_COLORS: Record<BusbarMaterialType, { color: number; metalness: number; roughness: number }> = {
  copper: { color: 0xc97b4c, metalness: 0.94, roughness: 0.24 },
  nickel: { color: 0xd8dee6, metalness: 0.92, roughness: 0.22 },
  tinned: { color: 0xc4ccd4, metalness: 0.88, roughness: 0.30 },
};

export const ENCLOSURE_FINISHES: Record<EnclosureFinish, { color: number; metalness: number; roughness: number }> = {
  silver: { color: 0xc5cdd6, metalness: 0.78, roughness: 0.34 },
  charcoal: { color: 0x3b444f, metalness: 0.58, roughness: 0.42 },
  steel_blue: { color: 0x455a70, metalness: 0.55, roughness: 0.40 },
};
