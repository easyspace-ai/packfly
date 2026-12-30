import type {
  ComponentCutoutSpec,
  EnclosureComponentInstance,
  EnclosureCutout,
  EnclosureDims,
  LidConfig,
  OutlinePoint,
  PackSnapshot,
} from '../types/pack';
import {
  COMPONENT_SPECS,
  getComponentVariant,
  getEffectiveSizeMm,
} from './enclosureComponents';
import {
  deriveSurfaces,
  fitsOnSurface,
  resolveComponentSurface,
  surfaceLabel,
  surfaceToLegacyFace,
  type EnclosureSurface,
} from './surfaces';

/**
 * 组件自动开孔（派生口径）
 * ------------------------
 * 开孔不落存储：由组件实例 + 规格表实时派生（deriveComponentCutouts），
 * 组件移动/跨面/旋转/换变体/删除时开孔天然同步，无陈旧数据。
 * 手动开孔仍存 snapshot.cutouts；effectiveCutouts = 手动 + 派生，
 * 是校验/3D/展开/交付的统一入口。
 * 旧工程：schema 导入时把缺失 autoCutout 的组件显式置 false，
 * 老方案展开图不会突然多孔；属性里手动开启即生成。
 * 坐标口径：派生孔 u/v 为所在面片局部坐标（与组件一致，TOP 的 v=-z）；
 * 手动顶盖孔沿用旧口径 v=z（无 surfaceId 区分），展开/3D 分别处理。
 */

/** 组件的开孔规格：变体 cutouts 优先，否则类型级；空 = 无开孔。 */
export function getComponentCutoutSpecs(
  comp: Pick<EnclosureComponentInstance, 'type' | 'variantId'>,
): ComponentCutoutSpec[] {
  const variant = getComponentVariant(comp);
  if (variant?.cutouts) return variant.cutouts;
  return COMPONENT_SPECS[comp.type].cutouts ?? [];
}

export function componentAutoCutoutEnabled(
  comp: Pick<EnclosureComponentInstance, 'autoCutout'>,
): boolean {
  return comp.autoCutout !== false;
}

/** 开孔规格的人读描述，如「Ø22.5 圆孔」「74×34 圆角矩形 ×2」。 */
export function describeCutoutSpec(spec: ComponentCutoutSpec): string {
  if (spec.shape === 'circle') return `Ø${spec.widthMm} 圆孔`;
  const shapeName = spec.shape === 'round-rect' ? '圆角矩形' : '矩形';
  return `${spec.widthMm}×${spec.heightMm} ${shapeName}`;
}

/** 组件开孔摘要（属性面板用）：无孔返回 null。 */
export function describeComponentCutouts(
  comp: Pick<EnclosureComponentInstance, 'type' | 'variantId'>,
): string | null {
  const specs = getComponentCutoutSpecs(comp);
  if (specs.length === 0) return null;
  const groups = new Map<string, number>();
  for (const s of specs) {
    const key = `${s.label ?? '开孔'} ${describeCutoutSpec(s)}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups.entries()]
    .map(([k, n]) => (n > 1 ? `${k} ×${n}` : k))
    .join(' · ');
}

function rotateOffset(du: number, dv: number, rotDeg: number): { du: number; dv: number } {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { du: du * cos - dv * sin, dv: du * sin + dv * cos };
}

/** 由组件列表派生自动开孔（确定性 id，幂等）。 */
export function deriveComponentCutouts(
  components: EnclosureComponentInstance[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): EnclosureCutout[] {
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  const out: EnclosureCutout[] = [];
  for (const comp of components) {
    if (!componentAutoCutoutEnabled(comp)) continue;
    const specs = getComponentCutoutSpecs(comp);
    if (specs.length === 0) continue;
    const surf = resolveComponentSurface(comp, surfaces);
    const rotated = Math.abs(comp.rotDeg % 180) === 90;
    const variant = getComponentVariant(comp);
    const compName = variant
      ? `${COMPONENT_SPECS[comp.type].shortName} ${variant.label}`
      : COMPONENT_SPECS[comp.type].shortName;
    specs.forEach((spec, i) => {
      const { du, dv } = rotateOffset(spec.du ?? 0, spec.dv ?? 0, comp.rotDeg);
      out.push({
        id: `auto:${comp.id}:${i}`,
        label: `${compName} · ${spec.label ?? '开孔'}`,
        face: surf.kind === 'bottom' ? 'bottom' : surfaceToLegacyFace(surf),
        shape: spec.shape,
        widthMm: rotated ? spec.heightMm : spec.widthMm,
        heightMm: rotated ? spec.widthMm : spec.heightMm,
        u: Math.round((comp.u + du) * 10) / 10,
        v: Math.round((comp.v + dv) * 10) / 10,
        surfaceId: surf.id,
        cornerRadiusMm: spec.cornerRadiusMm,
        componentId: comp.id,
        auto: true,
      });
    });
  }
  return out;
}

/**
 * 生效开孔 = 手动开孔（存储）+ 组件派生开孔。
 * 存储里若混入 auto 标记的孔（外部导入）直接剔除，避免与派生重复。
 */
export function effectiveCutouts(
  snapshot: Pick<PackSnapshot, 'cutouts' | 'components' | 'enclosure' | 'outline' | 'lid'>,
  components?: EnclosureComponentInstance[],
): EnclosureCutout[] {
  const manual = (snapshot.cutouts ?? []).filter((c) => !c.auto);
  const comps = components ?? snapshot.components ?? [];
  return [...manual, ...deriveComponentCutouts(comps, snapshot.enclosure, snapshot.outline, snapshot.lid)];
}

/** 开孔所在面片解析：surfaceId 优先；手动旧孔按 face 极值段。 */
export function resolveCutoutSurface(
  cut: EnclosureCutout,
  surfaces: EnclosureSurface[],
): EnclosureSurface {
  return resolveComponentSurface(
    { face: cut.face === 'bottom' ? 'top' : cut.face, surfaceId: cut.surfaceId },
    surfaces,
  );
}

/**
 * 开孔校验（面片口径）：越界/距边、孔-孔重叠、孔-组件占面重叠
 * （自动孔与其归属组件的重叠是设计意图，不计；同组件的多个孔互不计）。
 * 手动顶盖孔 u/v 为旧口径 (x, z)，校验前换算到面片口径 (x, -z)。
 */
export function validateCutoutsSurface(
  cutouts: EnclosureCutout[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  components: EnclosureComponentInstance[] = [],
  lid?: LidConfig,
): EnclosureCutout[] {
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  const margin = 4;
  const norm = cutouts.map((cut) => {
    const surf =
      cut.face === 'bottom' && !cut.surfaceId
        ? surfaces.find((s) => s.id === 'BOTTOM') ?? surfaces[0]
        : resolveCutoutSurface(cut, surfaces);
    // 手动顶/底孔旧口径 v=z；面片口径 TOP v=-z、BOTTOM v=z。
    const v = surf.kind === 'top' && !cut.surfaceId ? -cut.v : cut.v;
    return { cut, surf, u: cut.u, v };
  });
  const compRects = components.map((c) => ({
    comp: c,
    surf: resolveComponentSurface(c, surfaces),
    size: getEffectiveSizeMm(c),
  }));

  return norm.map(({ cut, surf, u, v }) => {
    const reasons: string[] = [];
    if (!fitsOnSurface(surf, u, v, { w: cut.widthMm, h: cut.heightMm }, margin)) {
      reasons.push(`超出${surfaceLabel(surf)}边界或距边 <${margin}mm`);
    }
    for (const o of norm) {
      if (o.cut.id === cut.id || o.surf.id !== surf.id) continue;
      if (cut.componentId && o.cut.componentId === cut.componentId) continue;
      if (
        Math.abs(o.u - u) < (o.cut.widthMm + cut.widthMm) / 2 &&
        Math.abs(o.v - v) < (o.cut.heightMm + cut.heightMm) / 2
      ) {
        reasons.push(`与开孔「${o.cut.label}」重叠`);
        break;
      }
    }
    for (const r of compRects) {
      if (r.surf.id !== surf.id) continue;
      if (cut.componentId && r.comp.id === cut.componentId) continue;
      if (
        Math.abs(r.comp.u - u) < (r.size.w + cut.widthMm) / 2 &&
        Math.abs(r.comp.v - v) < (r.size.h + cut.heightMm) / 2
      ) {
        reasons.push(`与组件「${COMPONENT_SPECS[r.comp.type].shortName}」占面重叠`);
        break;
      }
    }
    return {
      ...cut,
      conflict: reasons.length > 0,
      conflictReason: reasons.length > 0 ? reasons.join('；') : undefined,
    };
  });
}

/** 车间开孔清单文本（交付包/说明用）：组件名/规格/孔形尺寸/所在面/位置。 */
export function cutoutListText(
  cutouts: EnclosureCutout[],
  enclosure: EnclosureDims,
  outline?: OutlinePoint[],
  lid?: LidConfig,
): string {
  const surfaces = deriveSurfaces(enclosure, outline, lid);
  const lines = [
    'OpenPack 箱体开孔清单（单位 mm，u/v 为所在面局部坐标）',
    '开孔尺寸为行业通用值，待供应商校准；加工以展开 DXF 的 CUT 图层为准。',
    '',
  ];
  if (cutouts.length === 0) {
    lines.push('（无开孔）');
    return lines.join('\n') + '\n';
  }
  cutouts.forEach((c, i) => {
    const surf = resolveCutoutSurface(c, surfaces);
    const size =
      c.shape === 'circle' ? `Ø${c.widthMm}` : `${c.widthMm}×${c.heightMm}`;
    const shapeName =
      c.shape === 'circle' ? '圆孔' : c.shape === 'round-rect' ? '圆角矩形' : c.shape === 'polygon' ? '多边形' : '矩形';
    lines.push(
      `${String(i + 1).padStart(2, '0')}. ${c.label} | ${shapeName} ${size} | ${surfaceLabel(surf)} | u ${Math.round(c.u)} v ${Math.round(c.v)} | ${c.auto ? '组件自动孔' : '手动孔'}${c.conflict ? ` | ⚠ ${c.conflictReason ?? '冲突'}` : ''}`,
    );
  });
  return lines.join('\n') + '\n';
}
