/**
 * 演示动画时间轴（纯逻辑，无 three/React 依赖，可单测）。
 *
 * 三种脚本共用同一套分层口径：
 * - assembly 装配叙事：箱体→支架/绝缘→电芯分组落位→汇流排→采样线/BMS→
 *   包覆→盖板合箱→成品环绕，逐步累积显隐、当前层高亮、相机逐站移动；
 * - orbit 成品环绕：整包实体 360° 环绕（发客户/录屏）；
 * - explode 爆炸视图：分层展开波形 + 轴线引导（滑杆手动控制在 App 侧）。
 *
 * 动画只产出「帧描述」，视口按帧应用显隐/淡化/机位，不写工程数据，
 * 退出演示即恢复（App 传 null 帧）。
 */

export type DemoScriptId = 'assembly' | 'orbit' | 'explode';

export type DemoLayerId =
  | 'enclosure' // 箱体（托盘/侧壁）
  | 'holder' // 支架 / 绝缘衬垫
  | 'cells' // 电芯 + 编号
  | 'busbar' // 汇流排
  | 'bms' // 采样线 / BMS
  | 'wrap' // 包覆 / 密封
  | 'lid' // 盖板
  | 'components'; // 面板组件

export const DEMO_LAYERS: DemoLayerId[] = [
  'enclosure',
  'holder',
  'cells',
  'busbar',
  'bms',
  'wrap',
  'lid',
  'components',
];

export interface DemoCamera {
  /** 方位角（度，0=正前方 +Z，逆时针为正） */
  azimuthDeg: number;
  /** 俯仰角（度，0=水平，90=正上方） */
  elevationDeg: number;
  /** 距离倍率（相对适配距离） */
  distScale: number;
}

export interface AssemblyStep {
  id: string;
  title: string;
  /** 字幕副文案模板，{sp}/{voltage}/{capacity}/{dims} 由 App 填充 */
  detail: string;
  /** 本步新出现的层（累积） */
  adds: DemoLayerId[];
  highlight: DemoLayerId;
  camera: DemoCamera;
  enclosureMode: 'xray' | 'solid';
  /** 本步目标爆炸量 */
  explode: number;
  /** 时长权重 */
  weight: number;
}

export const ASSEMBLY_STEPS: AssemblyStep[] = [
  {
    id: 'enclosure',
    title: '1 · 箱体就位',
    detail: '外形 {dims} mm · 钣金箱体',
    adds: ['enclosure'],
    highlight: 'enclosure',
    camera: { azimuthDeg: 38, elevationDeg: 26, distScale: 1.05 },
    enclosureMode: 'xray',
    explode: 0,
    weight: 1,
  },
  {
    id: 'holder',
    title: '2 · 支架与绝缘',
    detail: '定位支架 + 环氧绝缘衬垫，防震防短路',
    adds: ['holder'],
    highlight: 'holder',
    camera: { azimuthDeg: 18, elevationDeg: 42, distScale: 0.95 },
    enclosureMode: 'xray',
    explode: 0,
    weight: 1,
  },
  {
    id: 'cells',
    title: '3 · 电芯分组落位',
    detail: '{sp} · {voltage}V · {capacity}Ah',
    adds: ['cells'],
    highlight: 'cells',
    camera: { azimuthDeg: -24, elevationDeg: 48, distScale: 0.9 },
    enclosureMode: 'xray',
    explode: 0,
    weight: 1.6,
  },
  {
    id: 'busbar',
    title: '4 · 汇流排连接',
    detail: '串并汇流排焊接，总正总负引出',
    adds: ['busbar'],
    highlight: 'busbar',
    camera: { azimuthDeg: -52, elevationDeg: 38, distScale: 0.85 },
    enclosureMode: 'xray',
    explode: 0,
    weight: 1.1,
  },
  {
    id: 'bms',
    title: '5 · 采样线与 BMS',
    detail: '逐串采样 + 保护板，过充过放过流保护',
    adds: ['bms'],
    highlight: 'bms',
    camera: { azimuthDeg: -86, elevationDeg: 30, distScale: 0.92 },
    enclosureMode: 'xray',
    explode: 0.12,
    weight: 1.1,
  },
  {
    id: 'wrap',
    title: '6 · 包覆密封',
    detail: '绝缘包覆 + 密封条，整包防护',
    adds: ['wrap'],
    highlight: 'wrap',
    camera: { azimuthDeg: -128, elevationDeg: 28, distScale: 1 },
    enclosureMode: 'xray',
    explode: 0,
    weight: 0.9,
  },
  {
    id: 'lid',
    title: '7 · 盖板合箱',
    detail: '盖板合箱紧固，面板组件就位',
    adds: ['lid', 'components'],
    highlight: 'lid',
    camera: { azimuthDeg: -168, elevationDeg: 24, distScale: 1.05 },
    enclosureMode: 'solid',
    explode: 0,
    weight: 1.1,
  },
  {
    id: 'hero',
    title: '成品展示',
    detail: '{sp} · {voltage}V · {capacity}Ah · {energy}kWh',
    adds: [],
    highlight: 'components',
    camera: { azimuthDeg: -168, elevationDeg: 22, distScale: 1.08 },
    enclosureMode: 'solid',
    explode: 0,
    weight: 1.7,
  },
];

export interface DemoFrame {
  script: DemoScriptId;
  progress: number;
  stepIndex: number;
  /** 当前步内进度 0..1 */
  stepProgress: number;
  title: string;
  detail: string;
  visibleLayers: DemoLayerId[];
  highlight: DemoLayerId | null;
  enclosureMode: 'xray' | 'solid';
  explode: number;
  /** 电芯分组揭示比例 0..1（按串组顺序） */
  cellReveal: number;
  /** 当前层落位动画 0..1（1=已落位） */
  settle: number;
  camera: DemoCamera;
  /** 爆炸轴线引导 */
  axisGuides: boolean;
}

export const DEMO_DURATIONS: Record<DemoScriptId, number> = {
  assembly: 16,
  orbit: 10,
  explode: 8,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 步边界（归一化进度） */
export function assemblyStepBounds(): Array<{ start: number; end: number }> {
  const total = ASSEMBLY_STEPS.reduce((s, x) => s + x.weight, 0);
  let acc = 0;
  return ASSEMBLY_STEPS.map((s) => {
    const start = acc / total;
    acc += s.weight;
    return { start, end: acc / total };
  });
}

export function demoFrameAt(progress: number, script: DemoScriptId): DemoFrame {
  const p = clamp01(progress);
  if (script === 'orbit') {
    return {
      script,
      progress: p,
      stepIndex: ASSEMBLY_STEPS.length - 1,
      stepProgress: p,
      title: '成品环绕展示',
      detail: '{sp} · {voltage}V · {capacity}Ah · {energy}kWh',
      visibleLayers: [...DEMO_LAYERS],
      highlight: null,
      enclosureMode: 'solid',
      explode: 0,
      cellReveal: 1,
      settle: 1,
      camera: { azimuthDeg: 38 - p * 360, elevationDeg: 24, distScale: 1.05 },
      axisGuides: false,
    };
  }
  if (script === 'explode') {
    const wave = Math.sin(p * Math.PI);
    return {
      script,
      progress: p,
      stepIndex: 4,
      stepProgress: p,
      title: '结构爆炸拆解',
      detail: '盖板 / 组件 / 汇流排 / BMS / 电芯 / 箱体分层展开',
      visibleLayers: [...DEMO_LAYERS],
      highlight: null,
      enclosureMode: 'xray',
      explode: Number(wave.toFixed(3)),
      cellReveal: 1,
      settle: 1,
      camera: { azimuthDeg: 38 - p * 140, elevationDeg: 30, distScale: 1.18 },
      axisGuides: wave > 0.04,
    };
  }
  // assembly
  const bounds = assemblyStepBounds();
  let stepIndex = bounds.findIndex((b) => p < b.end);
  if (stepIndex < 0) stepIndex = ASSEMBLY_STEPS.length - 1;
  const b = bounds[stepIndex];
  const stepProgress = clamp01((p - b.start) / Math.max(1e-6, b.end - b.start));
  const step = ASSEMBLY_STEPS[stepIndex];
  const prev = ASSEMBLY_STEPS[Math.max(0, stepIndex - 1)];

  const visible = new Set<DemoLayerId>();
  for (let i = 0; i <= stepIndex; i++) {
    for (const l of ASSEMBLY_STEPS[i].adds) visible.add(l);
  }
  // 相机在步前 55% 平滑移动到本步机位，其余时间停稳看细节
  const camT = stepIndex === 0 ? 0 : smooth(stepProgress / 0.55);
  const camera: DemoCamera = {
    azimuthDeg: lerp(prev.camera.azimuthDeg, step.camera.azimuthDeg, camT),
    elevationDeg: lerp(prev.camera.elevationDeg, step.camera.elevationDeg, camT),
    distScale: lerp(prev.camera.distScale, step.camera.distScale, camT),
  };
  // 成品步继续环绕
  if (step.id === 'hero') {
    camera.azimuthDeg = step.camera.azimuthDeg - smooth(stepProgress) * 110;
  }
  const cellReveal =
    step.id === 'cells'
      ? smooth(stepProgress / 0.85)
      : stepIndex > ASSEMBLY_STEPS.findIndex((s) => s.id === 'cells')
        ? 1
        : 0;
  return {
    script,
    progress: p,
    stepIndex,
    stepProgress,
    title: step.title,
    detail: step.detail,
    visibleLayers: DEMO_LAYERS.filter((l) => visible.has(l)),
    highlight: step.id === 'hero' ? null : step.highlight,
    enclosureMode: step.enclosureMode,
    explode: Number(lerp(prev.explode, step.explode, smooth(stepProgress / 0.6)).toFixed(3)),
    cellReveal,
    settle: smooth(stepProgress / 0.7),
    camera,
    axisGuides: false,
  };
}

/** 跳到第 i 步起点的进度 */
export function assemblyStepStartProgress(stepIndex: number): number {
  const bounds = assemblyStepBounds();
  const i = Math.max(0, Math.min(bounds.length - 1, stepIndex));
  return bounds[i].start + 0.0001;
}

/** 字幕模板填充 */
export function fillDemoDetail(
  template: string,
  vars: { sp: string; voltage: string; capacity: string; energy: string; dims: string },
): string {
  return template
    .replaceAll('{sp}', vars.sp)
    .replaceAll('{voltage}', vars.voltage)
    .replaceAll('{capacity}', vars.capacity)
    .replaceAll('{energy}', vars.energy)
    .replaceAll('{dims}', vars.dims);
}

/** 导出画幅预设 */
export const EXPORT_ASPECTS = {
  vertical: { id: 'vertical', label: '竖版 9:16', width: 720, height: 1280 },
  landscape: { id: 'landscape', label: '横版 16:9', width: 1280, height: 720 },
} as const;
export type ExportAspectId = keyof typeof EXPORT_ASPECTS;

/**
 * 演示缩放：用户缩放作为距离倍率叠加在脚本相机上（zoom>1 更近），
 * 播放/相机接管时不被冲掉；拖动旋转仍让出相机控制（App 侧口径）。
 */
export const DEMO_ZOOM_MIN = 0.45;
export const DEMO_ZOOM_MAX = 2.6;

export function clampDemoZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(DEMO_ZOOM_MIN, Math.min(DEMO_ZOOM_MAX, zoom));
}

/** 滚轮 → 新缩放倍率（deltaMode: 0=px 1=行 2=页；ctrl=触控板捏合，步进更细） */
export function demoZoomFromWheel(
  current: number,
  deltaY: number,
  deltaMode: number,
  ctrlKey: boolean,
): number {
  const unit = deltaMode === 1 ? 33 : deltaMode === 2 ? 400 : 1;
  const step = ctrlKey ? 0.01 : 0.0016;
  return clampDemoZoom(current * Math.exp(-deltaY * unit * step));
}

/** 双指捏合：按两指距离比缩放 */
export function demoZoomFromPinch(current: number, prevDist: number, nextDist: number): number {
  if (prevDist <= 0 || nextDist <= 0) return clampDemoZoom(current);
  return clampDemoZoom(current * (nextDist / prevDist));
}

/** 竖版取景时脚本相机距离补偿（窄画幅要退远才装得下整包） */
export function demoAspectDistFactor(aspect: ExportAspectId): number {
  return aspect === 'vertical' ? 1.65 : 1;
}
