import { describe, expect, test } from 'bun:test';
import type {
  EnclosureComponentInstance,
  EnclosureDims,
  OutlinePoint,
} from '../src/types/pack';
import {
  deriveComponentCutouts,
  effectiveCutouts,
  getComponentCutoutSpecs,
  validateCutoutsSurface,
} from '../src/utils/componentCutouts';
import { buildUnfoldDxf } from '../src/export/unfoldDxf';
import { parsePackSnapshot } from '../src/io/schema';

const ENC: EnclosureDims = { innerW: 430, innerD: 300, innerH: 240, wallT: 2 };
// L 形轮廓（内腔口径）：凹口在右前
const L_OUTLINE: OutlinePoint[] = [
  { x: -215, z: -150 },
  { x: 215, z: -150 },
  { x: 215, z: 25 },
  { x: 55, z: 25 },
  { x: 55, z: 150 },
  { x: -215, z: 150 },
];

function comp(
  patch: Partial<EnclosureComponentInstance> & Pick<EnclosureComponentInstance, 'type'>,
): EnclosureComponentInstance {
  return {
    id: 'c1',
    face: 'front',
    u: 0,
    v: 0,
    rotDeg: 0,
    autoCutout: true,
    ...patch,
  };
}

describe('组件自动开孔派生', () => {
  test('单孔组件：电压表 Ø67 圆孔跟随位置与面片', () => {
    const cuts = deriveComponentCutouts(
      [comp({ type: 'voltmeter', u: -80, v: 30 })],
      ENC,
    );
    expect(cuts).toHaveLength(1);
    expect(cuts[0].shape).toBe('circle');
    expect(cuts[0].widthMm).toBe(67);
    expect(cuts[0].u).toBe(-80);
    expect(cuts[0].v).toBe(30);
    expect(cuts[0].auto).toBe(true);
    expect(cuts[0].componentId).toBe('c1');
    expect(cuts[0].surfaceId).toBeTruthy();
  });

  test('多孔组件：提手双座孔，孔距随变体长度', () => {
    const c160 = deriveComponentCutouts(
      [comp({ type: 'handle', face: 'top', variantId: '3505-160-silver' })],
      ENC,
    );
    expect(c160).toHaveLength(2);
    expect(c160.map((c) => c.u).sort((a, b) => a - b)).toEqual([-60, 60]);

    const c240 = deriveComponentCutouts(
      [comp({ type: 'handle', face: 'top', variantId: '3507-240-304' })],
      ENC,
    );
    expect(c240.map((c) => c.u).sort((a, b) => a - b)).toEqual([-100, 100]);
  });

  test('变体切换改孔径：防水接头 M12→M40、开关灯环/船型', () => {
    const m12 = deriveComponentCutouts(
      [comp({ type: 'waterproof_gland', variantId: 'm12' })],
      ENC,
    );
    const m40 = deriveComponentCutouts(
      [comp({ type: 'waterproof_gland', variantId: 'm40' })],
      ENC,
    );
    expect(m12[0].widthMm).toBe(12.5);
    expect(m40[0].widthMm).toBe(40.5);

    const lamp = deriveComponentCutouts(
      [comp({ type: 'power_switch', variantId: 'lamp-green-power' })],
      ENC,
    );
    const rocker = deriveComponentCutouts(
      [comp({ type: 'power_switch', variantId: 'rocker-red' })],
      ENC,
    );
    expect(lamp[0].shape).toBe('circle');
    expect(lamp[0].widthMm).toBe(22.5);
    expect(rocker[0].shape).toBe('rect');
    expect(rocker[0].widthMm).toBe(28);
  });

  test('贴标无孔；autoCutout=false 不生成', () => {
    expect(deriveComponentCutouts([comp({ type: 'label', face: 'top' })], ENC)).toHaveLength(0);
    expect(
      deriveComponentCutouts([comp({ type: 'voltmeter', autoCutout: false })], ENC),
    ).toHaveLength(0);
    expect(getComponentCutoutSpecs({ type: 'label' })).toHaveLength(0);
  });

  test('旋转 90°：孔偏移与宽高同步旋转', () => {
    const cuts = deriveComponentCutouts(
      [comp({ type: 'handle', face: 'top', variantId: '3505-160-silver', rotDeg: 90, u: 10, v: 20 })],
      ENC,
    );
    // du=±60 旋转后落到 v 方向
    expect(cuts.map((c) => [c.u, c.v]).sort()).toEqual([
      [10, -40],
      [10, 80],
    ]);
    expect(cuts[0].widthMm).toBe(14);
    expect(cuts[0].heightMm).toBe(26);
  });

  test('移动/跨面/删除天然同步（派生口径）', () => {
    const before = deriveComponentCutouts([comp({ type: 'voltmeter', u: 0 })], ENC);
    const moved = deriveComponentCutouts(
      [comp({ type: 'voltmeter', face: 'left', u: 40, v: -20 })],
      ENC,
    );
    expect(moved[0].surfaceId).not.toBe(before[0].surfaceId);
    expect(moved[0].u).toBe(40);
    expect(deriveComponentCutouts([], ENC)).toHaveLength(0);
  });

  test('effectiveCutouts = 手动 + 派生，存储中的 auto 孔被剔除防重复', () => {
    const snap = {
      enclosure: ENC,
      cutouts: [
        { id: 'm1', label: '手动孔', face: 'front' as const, shape: 'circle' as const, widthMm: 20, heightMm: 20, u: 100, v: 0 },
        { id: 'auto:c1:0', label: '旧派生', face: 'front' as const, shape: 'circle' as const, widthMm: 67, heightMm: 67, u: 0, v: 0, auto: true, componentId: 'c1' },
      ],
      components: [comp({ type: 'voltmeter' })],
    };
    const eff = effectiveCutouts(snap);
    expect(eff).toHaveLength(2);
    expect(eff.filter((c) => c.auto)).toHaveLength(1);
    expect(eff[0].id).toBe('m1');
  });
});

describe('开孔校验', () => {
  test('孔越界/距边太近报冲突并带原因', () => {
    const cuts = deriveComponentCutouts(
      [comp({ type: 'voltmeter', u: 200, v: 0 })],
      ENC,
    );
    const [v] = validateCutoutsSurface(cuts, ENC, undefined, [
      comp({ type: 'voltmeter', u: 200, v: 0 }),
    ]);
    expect(v.conflict).toBe(true);
    expect(v.conflictReason).toContain('边界');
  });

  test('孔与其它组件占面重叠报冲突；与归属组件不计', () => {
    const a = comp({ id: 'a', type: 'voltmeter', u: 0, v: 0 });
    const b = comp({ id: 'b', type: 'soc_display', u: 30, v: 0 });
    const cuts = deriveComponentCutouts([a], ENC);
    const [alone] = validateCutoutsSurface(cuts, ENC, undefined, [a]);
    expect(alone.conflict).toBe(false);
    const [withB] = validateCutoutsSurface(cuts, ENC, undefined, [a, b]);
    expect(withB.conflict).toBe(true);
    expect(withB.conflictReason).toContain('占面重叠');
  });

  test('手动孔与自动孔重叠报冲突', () => {
    const a = comp({ id: 'a', type: 'voltmeter', u: 0, v: 0 });
    const eff = effectiveCutouts({
      enclosure: ENC,
      components: [a],
      cutouts: [
        { id: 'm1', label: '手动孔', face: 'front', shape: 'circle', widthMm: 30, heightMm: 30, u: 10, v: 0 },
      ],
    });
    const validated = validateCutoutsSurface(eff, ENC, undefined, [a]);
    expect(validated.every((c) => c.conflict)).toBe(true);
  });

  test('顶盖凹口缺口上的孔报越界（L 形）', () => {
    // TOP 面片 v=-z；凹口区 x>55 且 z>25 → u=130, v=-90
    const handle = comp({
      type: 'handle',
      face: 'top',
      surfaceId: 'TOP',
      variantId: '3505-145-silver',
      u: 130,
      v: -90,
    });
    const cuts = deriveComponentCutouts([handle], ENC, L_OUTLINE);
    const validated = validateCutoutsSurface(cuts, ENC, L_OUTLINE, [handle]);
    expect(validated.some((c) => c.conflict)).toBe(true);
  });
});

describe('展开落孔', () => {
  test('矩形仓：自动孔进展开 DXF 的 CUT 图层', () => {
    const cuts = deriveComponentCutouts([comp({ type: 'voltmeter', u: -80, v: 20 })], ENC);
    const dxf = buildUnfoldDxf(ENC, cuts, {});
    expect(dxf).toContain('CUT');
    // 圆孔实体（CIRCLE）在 DXF 中
    expect(dxf).toContain('CIRCLE');
  });

  test('顶盖自动孔 v 口径换算：面片 v=-z 落板为 z', () => {
    // 提手在顶盖 u=0, v=60（面片口径，z=-60）；展开 TOP 板孔应落在 z=-60 处，
    // 与手动孔 v=-60（旧口径 z）落点一致 → 两份 DXF 的 CUT 实体坐标相同。
    const auto = deriveComponentCutouts(
      [comp({ type: 'handle', face: 'top', surfaceId: 'TOP', variantId: '3505-145-silver', u: 0, v: 60 })],
      ENC,
    );
    const manual = auto.map((c) => ({
      ...c,
      auto: undefined,
      componentId: undefined,
      surfaceId: undefined,
      v: -c.v,
    }));
    const dxfAuto = buildUnfoldDxf(ENC, auto, {});
    const dxfManual = buildUnfoldDxf(ENC, manual, {});
    expect(dxfAuto).toBe(dxfManual);
  });

  test('异形仓凹口壁自动孔按段落孔，无 WARNING', () => {
    // S3 = 凹口横壁（z=25 段），放防水接头
    const gland = comp({
      type: 'waterproof_gland',
      face: 'front',
      surfaceId: 'S3',
      variantId: 'm25',
      u: 0,
      v: 0,
    });
    const cuts = deriveComponentCutouts([gland], ENC, L_OUTLINE);
    expect(cuts[0].surfaceId).toBe('S3');
    const dxf = buildUnfoldDxf(ENC, cuts, { outline: L_OUTLINE });
    expect(dxf).toContain('CIRCLE');
    expect(dxf).not.toContain('WARNING SIDE CUTOUTS NOT MAPPED');
  });
});

describe('旧数据迁移', () => {
  test('旧工程组件无 autoCutout → 导入后默认关，不自动补孔；开启后生成', () => {
    const legacy = {
      cellModelId: '18650-3200',
      gridPattern: 'rect',
      gapMm: 2,
      cells: [{ id: 'cell1', x: 0, z: 0, seriesGroup: 1, polarity: 'pos_up' }],
      enclosure: ENC,
      components: [
        { id: 'old1', type: 'voltmeter', face: 'front', u: 0, v: 0, rotDeg: 0 },
      ],
      cutouts: [],
    };
    const parsed = parsePackSnapshot(legacy);
    expect(parsed.ok).toBe(true);
    const comps = parsed.snapshot!.components!;
    expect(comps[0].autoCutout).toBe(false);
    expect(deriveComponentCutouts(comps, ENC)).toHaveLength(0);
    const enabled = comps.map((c) => ({ ...c, autoCutout: true }));
    expect(deriveComponentCutouts(enabled, ENC)).toHaveLength(1);
  });
});
