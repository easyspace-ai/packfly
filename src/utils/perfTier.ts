/**
 * 大阵列性能档位：按电芯数量自动降级，保证编辑流畅、不卡死、不丢数据。
 * - full（≤240 支）：全画质，逐支建模（视觉与历史版本一致）
 * - balanced（241–600）：电芯/汇流排实例化，支架简化，阴影 1024
 * - fluid（>600）：实例化 + 支架无孔框 + 阴影 1024 + 像素比封顶 + 电流管简化
 * 手动覆盖：'quality' 强制全画质（大阵列可能卡，UI 明示），'fluid' 强制流畅。
 */
export type PerfMode = 'auto' | 'quality' | 'fluid';
export type PerfTier = 'full' | 'balanced' | 'fluid';

export interface PerfSettings {
  tier: PerfTier;
  /** 电芯/汇流排走 InstancedMesh */
  instanced: boolean;
  /** 支架：full=带孔挤出，frame=无孔框板 */
  holder: 'full' | 'frame';
  shadowMapSize: number;
  maxPixelRatio: number;
  /** 电流路径管分段上限 */
  flowTubeMaxSegments: number;
  /** 圆柱电芯径向分段 */
  cellSegments: number;
}

export const INSTANCED_THRESHOLD = 240;
export const FLUID_THRESHOLD = 600;

export function perfTierFor(cellCount: number, mode: PerfMode = 'auto'): PerfTier {
  if (mode === 'quality') return 'full';
  if (mode === 'fluid') return cellCount > INSTANCED_THRESHOLD ? 'fluid' : 'balanced';
  if (cellCount > FLUID_THRESHOLD) return 'fluid';
  if (cellCount > INSTANCED_THRESHOLD) return 'balanced';
  return 'full';
}

export function perfSettings(cellCount: number, mode: PerfMode = 'auto'): PerfSettings {
  const tier = perfTierFor(cellCount, mode);
  if (tier === 'full') {
    return {
      tier,
      instanced: false,
      holder: 'full',
      shadowMapSize: 2048,
      maxPixelRatio: 2,
      flowTubeMaxSegments: 4000,
      cellSegments: 28,
    };
  }
  if (tier === 'balanced') {
    return {
      tier,
      instanced: true,
      holder: 'frame',
      shadowMapSize: 1024,
      maxPixelRatio: 1.75,
      flowTubeMaxSegments: 1200,
      cellSegments: 20,
    };
  }
  return {
    tier,
    instanced: true,
    holder: 'frame',
    shadowMapSize: 1024,
    maxPixelRatio: 1.5,
    flowTubeMaxSegments: 600,
    cellSegments: 12,
  };
}

export function perfTierLabel(tier: PerfTier): string {
  return tier === 'full' ? '画质' : tier === 'balanced' ? '均衡' : '流畅';
}
