import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useI18n } from '../contexts/I18nContext';
import { fmtOutlineSelectionLabel } from '../utils/i18nData';
import {
  BusbarConfig,
  CameraViewPreset,
  CellColorMode,
  CellInstance,
  CellSpec,
  ClearanceReport,
  EnclosureColors,
  EnclosureComponentInstance,
  EnclosureComponentValidation,
  EnclosureDims,
  EnclosureFinish,
  EnclosureMode,
  EnclosureShape,
  GridPattern,
  InteractionMode,
  LidConfig,
  PackStats,
  ProjectedLabel,
  VisibilityConfig,
} from '../types/pack';
import { snapAndClampOnSurface } from '../utils/enclosureComponents';
import {
  EnclosureSurface,
  deriveSurfaces,
  mountableSurfaces,
  pointOnSurface,
  resolveComponentSurface,
  surfaceLabel,
} from '../utils/surfaces';
import {
  checkCandidatePlacement,
  computeBusbarSegments,
  getPitch,
  getSeriesColor,
  round2,
  snapToGrid,
} from '../utils/packMath';
import { buildBmsAndHarnessGroup } from './bmsMeshes';
import {
  buildEnclosureComponentGroup,
  createSocScreenTexture,
  getComponentWorldTransform,
  worldToSurfaceUV,
} from './componentMeshes';
import {
  buildCutoutsGroup,
  buildNonCylindricalCellGroup,
  createEnclosureLogoTexture,
} from './extraMeshes';
import { buildNumberStickers } from './numberStickers';
import { buildInstancedCells, type InstancedCells } from './cellInstances';
import { perfSettings, perfTierLabel, type PerfMode } from '../utils/perfTier';
import { numberStickerEntries } from '../utils/numberStickers';
import {
  MM,
  createBeveledPlateGeometry,
  createBusbarCapsuleGeometry,
  createCellHolderGeometry,
  holderOutlinePoints,
  createHollowFrameGeometry,
  createMountingFlangeGeometry,
  createOutlineFrameGeometry,
  createOutlinePlateGeometry,
  offsetPolygonMm,
} from './geometry';
import { ProceduralTextureSet, createProceduralTextures, getPowderBump, getTorxTexture } from './textures';
import { BUSBAR_COLORS, ENCLOSURE_FINISHES, detectSoftwareGl, disposeGroup } from './viewportHelpers';
import {
  EnclosureCutout,
  KeepOutZone,
  LabelInfo,
  ManualBusbarLink,
  OutlinePoint,
  OutlineSelection,
  SectionAxis,
} from '../types/pack';
import { getLayerStepMm } from '../utils/packMath';
import {
  EXPORT_ASPECTS,
  type DemoFrame,
  type DemoLayerId,
  type ExportAspectId,
} from '../utils/demoTimeline';
import { DEMO_FRAME_BOTTOM_RESERVE, fitDemoCameraDistance } from '../utils/demoFraming';
import { clipPolygonAxis, domeRect, lidHeightAt, normalizeLid, stepRiserSpan } from '../utils/lid';
import { rectOutline } from '../utils/outline';
import {
  dragDomeEdge,
  dragDomeHeight,
  dragDomeMove,
  dragStepHeight,
  dragStepSplit,
  edgeLength,
  edgeOutwardNormal,
  isValidDragOutline,
  moveKeepOut,
  moveVertex,
  outlineSelectionLabel,
  resizeKeepOut,
  snapOutlineValue,
  translateEdge,
} from '../utils/outlineDrag';

export interface PackViewportProps {
  cells: CellInstance[];
  spec: CellSpec;
  gapMm: number;
  gridPattern: GridPattern;
  enclosure: EnclosureDims;
  enclosureMode: EnclosureMode;
  enclosureFinish: EnclosureFinish;
  enclosureShape: EnclosureShape;
  enclosureColors: EnclosureColors;
  logoText?: string;
  /** 参数贴标标识字段（唯一编码/厂家/日期），3D 贴标面同步 */
  labelInfo?: LabelInfo;
  cutouts?: EnclosureCutout[];
  outline?: OutlinePoint[];
  lid?: LidConfig;
  keepOuts?: KeepOutZone[];
  manualLinks?: ManualBusbarLink[];
  sectionAxis: SectionAxis;
  sectionPct: number;
  wiringSourceId?: string | null;
  highlightCellIds?: string[];
  components: EnclosureComponentInstance[];
  /** BMS 选型库型号 id；3D 板子按型号尺寸成形 */
  bmsModelId?: string;
  componentValidations: Record<string, EnclosureComponentValidation>;
  selectedComponentId: string | null;
  stats: PackStats;
  busbarConfig: BusbarConfig;
  cellColorMode: CellColorMode;
  visibility: VisibilityConfig;
  interactionMode: InteractionMode;
  explodeAmount: number; // 0..1
  /** 演示动画帧（装配叙事/环绕/爆炸）；null=退出演示恢复设计态 */
  demoFrame?: DemoFrame | null;
  /** 演示相机是否接管（播放/拖进度时 true，用户拖动视角后 App 侧关闭） */
  demoCameraActive?: boolean;
  /** 演示用户缩放倍率（>1 更近），叠加在脚本相机距离上，播放时不被冲掉 */
  demoZoomScale?: number;
  /** 演示导出画幅：竖版时脚本相机退远构图，与取景框/导出裁切一致 */
  demoAspect?: ExportAspectId;
  /** 手动视角（相机未接管）下的缩放按钮命令：沿视线推拉相机 */
  demoZoomCommand?: { factor: number; nonce: number } | null;
  autoRotate?: boolean;
  autoRotateSpeed?: number;
  selectedCellId: string | null;
  clearance: ClearanceReport;
  cameraRequest: { preset: CameraViewPreset['id']; nonce: number } | null;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onSelectCell: (id: string | null) => void;
  onMoveCell: (id: string, x: number, z: number) => void;
  onCopyCell: (sourceId: string, x: number, z: number) => void;
  onBatchCopyCells?: (newCells: CellInstance[], feedbackLabel: string) => void;
  onFlipCell: (id: string) => void;
  onWireCellClick?: (id: string) => void;
  onSelectComponent: (id: string | null) => void;
  onMoveComponent: (id: string, surfaceId: string, u: number, v: number, commit: boolean) => void;
  onResizeEnclosure: (dims: EnclosureDims, commit: boolean) => void;
  onDragFeedback: (text: string | null, status?: 'ok' | 'warn') => void;
  /** 3D 箱体拖拽（enclosure 模式） */
  outlineEditActive?: boolean;
  outlineSelection?: OutlineSelection;
  outlineSnap?: boolean;
  onOutlineSelect?: (sel: OutlineSelection) => void;
  onOutlineDrag?: (
    outline: OutlinePoint[],
    enclosure: EnclosureDims,
    phase: 'start' | 'move' | 'commit' | 'revert',
    valid: boolean,
  ) => void;
  onInsertOutlineVertex?: (edgeIndex: number) => void;
  /** 直角/对称锁定（二期） */
  outlineLocks?: { rightAngle: boolean; symmetry: boolean };
  /** 禁布区/盖型拖拽：partial 覆盖 snapshot 对应字段，phase 与轮廓拖拽一致 */
  /** 界面主题（演示/导出由 App 侧固定浅色，不跟随） */
  theme?: 'light' | 'dark';
  onEnclosurePartDrag?: (
    partial: { keepOuts?: KeepOutZone[]; lid?: LidConfig },
    phase: 'start' | 'move' | 'commit' | 'revert',
  ) => void;
}

// Pre-allocated math helpers (zero GC in render loop)
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();

export function PackViewport3D(props: PackViewportProps) {
  const { isEn, tr } = useI18n();
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  const trRef = useRef(tr);
  trRef.current = tr;
  const fmtSurface = (surf: EnclosureSurface): string => {
    const t = trRef.current;
    if (surf.id === 'TOP2') return t('阶梯盖·阶梯区顶面', 'Stepped Lid · Upper');
    if (surf.id === 'DOME') return t('凸盖顶面', 'Dome Top');
    if (surf.id === 'RISER') return t('阶梯立面', 'Step Riser');
    if (surf.kind === 'top') return t('顶盖', 'Top Lid');
    if (surf.kind === 'bottom') return t('底面', 'Bottom');
    const dirMap: Record<string, string> = {
      front: 'Front',
      back: 'Back',
      left: 'Left',
      right: 'Right',
      top: 'Top',
      bottom: 'Bottom',
    };
    const zhDir = surf.legacyFace ? surfaceLabel(surf) : `侧壁 ${surf.id} · ${Math.round(surf.lengthMm)}mm`;
    const enDir = surf.legacyFace ? ` · ${dirMap[surf.legacyFace] ?? surf.legacyFace}` : '';
    return t(zhDir, `Wall ${surf.id}${enDir} · ${Math.round(surf.lengthMm)}mm`);
  };
  const mountRef = useRef<HTMLDivElement | null>(null);
  const axisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [contextLost, setContextLost] = useState(false);
  const [perfMode, setPerfMode] = useState<PerfMode>(() => {
    try {
      const v = localStorage.getItem('openpack_perf_mode');
      return v === 'quality' || v === 'fluid' ? v : 'auto';
    } catch {
      return 'auto';
    }
  });
  const perfModeRef = useRef(perfMode);
  perfModeRef.current = perfMode;
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const labelsRef = useRef<ProjectedLabel[]>([]);

  // Imperative rebuild hooks wired inside useEffect once
  const rebuildCellsRef = useRef<() => void>(() => {});
  const rebuildBusbarsRef = useRef<() => void>(() => {});
  const rebuildEnclosureRef = useRef<() => void>(() => {});
  const rebuildComponentsRef = useRef<() => void>(() => {});
  const rebuildHoldersRef = useRef<() => void>(() => {});
  const rebuildBmsRef = useRef<() => void>(() => {});
  const rebuildCutoutsRef = useRef<() => void>(() => {});
  const rebuildWrapRef = useRef<() => void>(() => {});
  const rebuildDimLinesRef = useRef<() => void>(() => {});
  const rebuildOutlineHandlesRef = useRef<() => void>(() => {});
  const applyExplodeRef = useRef<() => void>(() => {});
  const applyCameraPresetRef = useRef<(preset: CameraViewPreset['id']) => void>(() => {});
  const applyDemoZoomRef = useRef<(factor: number) => void>(() => {});
  const updateCursorRef = useRef<() => void>(() => {});
  const requestRenderRef = useRef<() => void>(() => {});
  const updateRingsRef = useRef<() => void>(() => {});
  const applyThemeRef = useRef<(dark: boolean) => void>(() => {});

  // 1. Mount Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);
    propsRef.current.onCanvasReady?.(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(0xeaf0f6);
    scene.background = bgColor;
    scene.fog = new THREE.Fog(0xeaf0f6, 14, 34);

    // Studio environment reflections (RoomEnvironment) on EVERY device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 80);
    camera.position.set(5.4, 4.1, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.6;
    controls.maxDistance = 60; // 竖版 fit-to-frame 距离可达 ~21+，上限须放行
    controls.maxPolarAngle = Math.PI - 0.02;
    controls.target.set(0, 0.8, 0);

    // 3-Point Studio Lighting + gentle underside fill for bottom-up 360° inspection
    const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0xa8b4c4, 1.0);
    scene.add(hemiLight);

    const bottomFillLight = new THREE.DirectionalLight(0xdde6f2, 0.65);
    bottomFillLight.position.set(1.5, -8, 2.5);
    scene.add(bottomFillLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(6.5, 9.5, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    const d = 5.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcfe0f5, 0.7);
    fillLight.position.set(-6, 4.5, -3);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.85);
    rimLight.position.set(-2, 6, -8);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures: ProceduralTextureSet = createProceduralTextures(maxAniso);

    // Studio floor + subtle architectural CAD grid + soft radial contact shadow
    const floorGeo = new THREE.PlaneGeometry(40, 40);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecf3,
      roughness: 0.92,
      metalness: 0.0,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.025;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridGeo = new THREE.PlaneGeometry(40, 40);
    gridGeo.rotateX(-Math.PI / 2);
    const gridMat = new THREE.MeshBasicMaterial({
      map: textures.studioGrid,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const gridMesh = new THREE.Mesh(gridGeo, gridMat);
    gridMesh.position.y = -0.02;
    scene.add(gridMesh);

    const contactGeo = new THREE.PlaneGeometry(1, 1);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    contactMesh.position.y = -0.012;
    scene.add(contactMesh);

    // 深色工作台：背景/雾/地面/网格/光照适配，箱体质感光影更出效果；浅色保持原口径
    const applyViewportTheme = (dark: boolean) => {
      bgColor.set(dark ? 0x11161f : 0xeaf0f6);
      (scene.fog as THREE.Fog).color.set(dark ? 0x11161f : 0xeaf0f6);
      floorMat.color.set(dark ? 0x161d27 : 0xe6ecf3);
      gridMat.color.set(dark ? 0x8fb4e8 : 0xffffff);
      gridMat.opacity = dark ? 0.55 : 0.9;
      contactMat.opacity = dark ? 0.72 : 0.52;
      hemiLight.intensity = dark ? 0.55 : 1.0;
      hemiLight.color.set(dark ? 0xdfe9f7 : 0xf6f9ff);
      hemiLight.groundColor.set(dark ? 0x2a3442 : 0xa8b4c4);
      keyLight.intensity = dark ? 2.15 : 1.85;
      rimLight.intensity = dark ? 1.25 : 0.85;
      fillLight.intensity = dark ? 0.45 : 0.7;
      bottomFillLight.intensity = dark ? 0.35 : 0.65;
      scene.environmentIntensity = dark ? 0.75 : 1.0;
      renderer.toneMappingExposure = dark ? 1.12 : 1.06;
      requestRenderRef.current();
    };
    applyThemeRef.current = applyViewportTheme;
    applyViewportTheme(propsRef.current.theme === 'dark');

    // Cutaway clipping plane (slices front +Z wall in cutaway mode)
    const cutawayPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100);

    // Shared PBR materials
    const sharedMats = {
      steelRim: new THREE.MeshStandardMaterial({
        color: 0xd5dce4,
        metalness: 0.92,
        roughness: 0.22,
        bumpMap: textures.brushedBump,
        bumpScale: 0.002,
      }),
      insulatorWhite: new THREE.MeshStandardMaterial({
        color: 0xf1f3f5,
        metalness: 0.0,
        roughness: 0.65,
      }),
      posCap: new THREE.MeshStandardMaterial({
        map: textures.posCapTex,
        metalness: 0.72,
        roughness: 0.28,
      }),
      negCap: new THREE.MeshStandardMaterial({
        map: textures.negCapTex,
        metalness: 0.72,
        roughness: 0.30,
      }),
      holderMat: new THREE.MeshStandardMaterial({
        color: 0x2c343d,
        metalness: 0.08,
        roughness: 0.72,
      }),
      epoxyMat: new THREE.MeshStandardMaterial({
        map: textures.epoxyTex,
        metalness: 0.05,
        roughness: 0.55,
      }),
      gasketMat: new THREE.MeshStandardMaterial({
        color: 0xd9753b,
        metalness: 0.0,
        roughness: 0.78,
      }),
      brassMat: new THREE.MeshStandardMaterial({
        color: 0xd1a954,
        metalness: 0.92,
        roughness: 0.22,
      }),
      termRed: new THREE.MeshStandardMaterial({
        color: 0xc23e36,
        metalness: 0.12,
        roughness: 0.42,
      }),
      termBlue: new THREE.MeshStandardMaterial({
        color: 0x2e5b88,
        metalness: 0.12,
        roughness: 0.42,
      }),
      screwMat: new THREE.MeshStandardMaterial({
        color: 0x454f5b,
        metalness: 0.85,
        roughness: 0.30,
      }),
      weldMat: new THREE.MeshStandardMaterial({
        color: 0x6f7985,
        metalness: 0.82,
        roughness: 0.38,
      }),
      selectionMat: new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        side: THREE.DoubleSide,
      }),
      collisionMat: new THREE.MeshBasicMaterial({
        color: 0xdc2626,
        side: THREE.DoubleSide,
      }),
      hoverMat: new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
      handleXMat: new THREE.MeshStandardMaterial({
        color: 0xc95343,
        metalness: 0.2,
        roughness: 0.38,
      }),
      handleZMat: new THREE.MeshStandardMaterial({
        color: 0x3b72ad,
        metalness: 0.2,
        roughness: 0.38,
      }),
      handleYMat: new THREE.MeshStandardMaterial({
        color: 0x438768,
        metalness: 0.2,
        roughness: 0.38,
      }),
      handleActiveMat: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.2,
        roughness: 0.3,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
      }),
      ghostValidMat: new THREE.MeshStandardMaterial({
        color: 0x16a34a,
        transparent: true,
        opacity: 0.36,
        roughness: 0.35,
        depthWrite: false,
      }),
      outlineVertexMat: new THREE.MeshStandardMaterial({
        color: 0x2563eb, metalness: 0.15, roughness: 0.35, emissive: 0x1d4ed8, emissiveIntensity: 0.25,
      }),
      outlineEdgeMat: new THREE.MeshStandardMaterial({
        color: 0xf59e0b, metalness: 0.15, roughness: 0.35, emissive: 0xd97706, emissiveIntensity: 0.25,
      }),
      outlineHeightMat: new THREE.MeshStandardMaterial({
        color: 0x438768, metalness: 0.15, roughness: 0.35, emissive: 0x2f6b4f, emissiveIntensity: 0.3,
      }),
      outlineActiveMat: new THREE.MeshStandardMaterial({
        color: 0xf97316, metalness: 0.15, roughness: 0.3, emissive: 0xea580c, emissiveIntensity: 0.55,
      }),
      outlineInvalidMat: new THREE.MeshStandardMaterial({
        color: 0xdc2626, metalness: 0.1, roughness: 0.4, emissive: 0xb91c1c, emissiveIntensity: 0.5,
      }),
      keepOutHandleMat: new THREE.MeshStandardMaterial({
        color: 0xdc2626, metalness: 0.15, roughness: 0.35, emissive: 0x991b1b, emissiveIntensity: 0.35,
      }),
      lidHandleMat: new THREE.MeshStandardMaterial({
        color: 0x7c3aed, metalness: 0.15, roughness: 0.35, emissive: 0x5b21b6, emissiveIntensity: 0.35,
      }),
      ghostInvalidMat: new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        transparent: true,
        opacity: 0.44,
        roughness: 0.35,
        depthWrite: false,
      }),
    };
    Object.values(sharedMats).forEach((m) => {
      m.userData.shared = true;
    });

    // Dynamic layered hierarchy for smooth exploded view
    const packRoot = new THREE.Group();
    scene.add(packRoot);

    const trayLayer = new THREE.Group();
    const linerLayer = new THREE.Group();
    const bottomBusbarLayer = new THREE.Group();
    const bottomHolderLayer = new THREE.Group();
    const cellsLayer = new THREE.Group();
    const topHolderLayer = new THREE.Group();
    const topBusbarLayer = new THREE.Group();
    const numbersLayer = new THREE.Group();
    const bmsLayer = new THREE.Group();
    const gasketLayer = new THREE.Group();
    const lidLayer = new THREE.Group();
    const componentsSideLayer = new THREE.Group();
    const componentsTopLayer = new THREE.Group();
    const surfaceProxyLayer = new THREE.Group();
    const cutoutsLayer = new THREE.Group();
    const wrapLayer = new THREE.Group();
    const handlesLayer = new THREE.Group();
    const outlineLayer = new THREE.Group();
    const dimLinesLayer = new THREE.Group();
    const flowLayer = new THREE.Group();

    packRoot.add(
      trayLayer,
      linerLayer,
      bottomBusbarLayer,
      bottomHolderLayer,
      cellsLayer,
      topHolderLayer,
      topBusbarLayer,
      numbersLayer,
      bmsLayer,
      wrapLayer,
      gasketLayer,
      lidLayer,
      componentsSideLayer,
      componentsTopLayer,
      surfaceProxyLayer,
      cutoutsLayer,
      handlesLayer,
      outlineLayer,
      dimLinesLayer,
      flowLayer,
    );

    // 爆炸视图轴线引导（四角竖直虚线，演示/展开时显示）
    const axisGuideGeo = new THREE.BufferGeometry();
    axisGuideGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(4 * 2 * 3), 3),
    );
    const axisGuides = new THREE.LineSegments(
      axisGuideGeo,
      new THREE.LineDashedMaterial({ color: 0x2563eb, dashSize: 0.09, gapSize: 0.06, transparent: true, opacity: 0.65 }),
    );
    axisGuides.visible = false;
    packRoot.add(axisGuides);

    // Drag ghost preview & dashed guide line
    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    const ghostCyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24), sharedMats.ghostValidMat);
    const ghostRing = new THREE.Mesh(new THREE.RingGeometry(1.06, 1.24, 32), sharedMats.selectionMat);
    ghostRing.rotation.x = -Math.PI / 2;
    ghostGroup.add(ghostCyl, ghostRing);
    scene.add(ghostGroup);

    const batchGhostGroup = new THREE.Group();
    batchGhostGroup.visible = false;
    scene.add(batchGhostGroup);

    const guideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0),
    ]);
    const guideMat = new THREE.LineDashedMaterial({
      color: 0x2563eb,
      dashSize: 0.08,
      gapSize: 0.05,
    });
    const guideLine = new THREE.Line(guideGeo, guideMat);
    guideLine.visible = false;
    scene.add(guideLine);

    // Interactive lookup lists
    let cellPickTargets: THREE.Mesh[] = [];
    let componentPickTargets: THREE.Mesh[] = [];
    let surfaceProxies: Array<{ surf: EnclosureSurface; mesh: THREE.Mesh }> = [];
    let currentSurfaces: EnclosureSurface[] = [];
    let screenTexCache: THREE.CanvasTexture | null = null;
    const cellGroupsById = new Map<string, THREE.Group>();
    const cellRingById = new Map<string, THREE.Mesh>();
    // 大阵列实例化电芯（>240 支）；小阵列走逐支建模保持视觉不变
    let instancedCells: InstancedCells | null = null;
    const perf = () => perfSettings(propsRef.current.cells.length, perfModeRef.current);
    let appliedShadowSize = 0;
    let appliedPixelRatio = 0;
    function applyPerfRendererSettings() {
      const ps = perf();
      if (!isSoftwareGl && appliedShadowSize !== ps.shadowMapSize) {
        appliedShadowSize = ps.shadowMapSize;
        keyLight.shadow.mapSize.set(ps.shadowMapSize, ps.shadowMapSize);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, ps.maxPixelRatio);
      if (Math.abs(appliedPixelRatio - pr) > 0.01) {
        appliedPixelRatio = pr;
        renderer.setPixelRatio(pr);
        renderer.setSize(container?.clientWidth || window.innerWidth, container?.clientHeight || window.innerHeight);
      }
    }
    /**
     * 大阵列快速拾取：InstancedMesh.raycast 会逐实例做三角形求交（1000 支
     * 每次 pointermove 都卡），改射线投到电芯顶/中平面取最近中心，
     * 1000 次简单距离计算远快于三角形求交。低角度侧面点击靠中平面兜底。
     */
    function pickCellIdFast(): string | null {
      const p = propsRef.current;
      if (!instancedCells || p.cells.length === 0) return null;
      const baseY = (p.enclosure.wallT + 4) * MM + 0.018;
      const cellH = p.spec.heightMm * MM;
      const fp = p.spec.form === 'cylindrical'
        ? { w: p.spec.diameterMm, d: p.spec.diameterMm }
        : { w: p.spec.widthMm ?? p.spec.diameterMm, d: p.spec.depthMm ?? p.spec.diameterMm };
      const maxDist = Math.max(fp.w, fp.d) * 0.75;
      let best: string | null = null;
      let bestDist = Infinity;
      for (const planeY of [baseY + cellH, baseY + cellH * 0.5]) {
        _dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
        if (!_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) continue;
        const mx = _hitPoint.x / MM;
        const mz = _hitPoint.z / MM;
        for (const c of p.cells) {
          if ((c.layerIndex ?? 0) > 0 && planeY < baseY + cellH) continue;
          const dx = c.x - mx;
          const dz = c.z - mz;
          const dist = Math.hypot(dx, dz);
          if (dist < bestDist) {
            bestDist = dist;
            best = c.id;
          }
        }
        if (bestDist <= maxDist) return best;
      }
      return bestDist <= maxDist * 1.6 ? best : null;
    }
    function cellIdFromHit(hit: THREE.Intersection): string | null {
      if (instancedCells && hit.object === instancedCells.pickMesh) {
        return hit.instanceId !== undefined ? (instancedCells.cellIds[hit.instanceId] ?? null) : null;
      }
      return (hit.object.userData.cellId as string) ?? null;
    }
    let resizeHandles: Array<{ axis: 'x' | 'z' | 'y'; mesh: THREE.Mesh; baseMat: THREE.Material }> = [];
    let outlineHandles: Array<{
      key: string;
      sel: OutlineSelection;
      mesh: THREE.Mesh;
      pick: THREE.Mesh;
      baseMat: THREE.Material;
      world: THREE.Vector3;
    }> = [];
    let hoveredOutlineKey: string | null = null;
    let lastEdgeClick: { index: number; time: number; x: number; y: number } | null = null;
    let previewOutline: OutlinePoint[] | null = null;
    let previewInvalid = false;

    // Smooth transition state
    let currentExplode = propsRef.current.explodeAmount;
    let cameraAnim: {
      active: boolean;
      targetPos: THREE.Vector3;
      targetLook: THREE.Vector3;
    } = {
      active: false,
      targetPos: camera.position.clone(),
      targetLook: controls.target.clone(),
    };

    // Current flow path data
    let flowCurves: THREE.CatmullRomCurve3[] = [];
    let flowBeads: THREE.Mesh[] = [];
    let flowPhase = 0;

    // Projected label anchor points updated on rebuild
    let labelAnchors: Array<{
      id: string;
      text: string;
      subtext?: string;
      pos: THREE.Vector3;
      tone?: ProjectedLabel['tone'];
      always?: boolean;
    }> = [];

    // Interaction state
    let hoveredCellId: string | null = null;
    let outlineApplyTimer: number | null = null;
    let pendingOutlineApply: (() => void) | null = null;
    let lastOutlineApplyMs = 0;
    function applyOutlineThrottled(fn: () => void) {
      const now = performance.now();
      if (now - lastOutlineApplyMs >= 33) {
        lastOutlineApplyMs = now;
        fn();
        return;
      }
      pendingOutlineApply = fn;
      if (outlineApplyTimer === null) {
        outlineApplyTimer = window.setTimeout(() => {
          outlineApplyTimer = null;
          lastOutlineApplyMs = performance.now();
          const f = pendingOutlineApply;
          pendingOutlineApply = null;
          f?.();
        }, 33);
      }
    }
    function flushOutlineApply() {
      if (outlineApplyTimer !== null) {
        clearTimeout(outlineApplyTimer);
        outlineApplyTimer = null;
      }
      const f = pendingOutlineApply;
      pendingOutlineApply = null;
      f?.();
    }
    let hoveredAxis: 'x' | 'z' | 'y' | null = null;
    let activeDrag:
      | {
          kind: 'cell_move' | 'cell_copy';
          sourceId: string;
          sourceX: number;
          sourceZ: number;
          targetX: number;
          targetZ: number;
          valid: boolean;
          pointerId: number;
          startedAt: number;
        }
      | {
          kind: 'cell_batch_copy';
          sourceId: string;
          sourceX: number;
          sourceZ: number;
          layerIndex: number;
          candidates: CellInstance[];
          label: string;
          valid: boolean;
          pointerId: number;
        }
      | {
          kind: 'resize';
          axis: 'x' | 'z' | 'y';
          startDims: EnclosureDims;
          startPoint: THREE.Vector3;
          startPointerY: number;
          currentDims: EnclosureDims;
          pointerId: number;
        }
      | {
          kind: 'outline_drag';
          sel: Exclude<OutlineSelection, null>;
          startOutline: OutlinePoint[];
          startEnclosure: EnclosureDims;
          grabDx: number;
          grabDz: number;
          startHitX: number;
          startHitZ: number;
          startPointerY: number;
          currentOutline: OutlinePoint[];
          currentEnclosure: EnclosureDims;
          valid: boolean;
          pointerId: number;
        }
      | {
          kind: 'part_drag';
          sel: Exclude<OutlineSelection, null>;
          startKeepOuts: KeepOutZone[];
          startLid: LidConfig;
          grabDx: number;
          grabDz: number;
          startPointerY: number;
          currentPartial: { keepOuts?: KeepOutZone[]; lid?: LidConfig };
          pointerId: number;
        }
      | {
          kind: 'component_drag';
          compId: string;
          comp: EnclosureComponentInstance;
          currentSurfaceId: string;
          currentU: number;
          currentV: number;
          grabOffsetU: number;
          grabOffsetV: number;
          pointerId: number;
        }
      | null = null;

    // Render-on-demand scheduler with software-WebGL pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTickMs = performance.now();

    function projectLabelsNow() {
      const p = propsRef.current;
      const showDims = p.visibility.dimensions;
      const rect = renderer.domElement.getBoundingClientRect();
      const w = rect.width || width;
      const h = rect.height || height;
      const next: ProjectedLabel[] = [];

      for (const a of labelAnchors) {
        if (!a.always && !showDims && !(activeDrag && activeDrag.kind === 'resize')) continue;
        _vec3.copy(a.pos).project(camera);
        const visible = _vec3.z > -1 && _vec3.z < 1;
        const x = ((_vec3.x + 1) / 2) * w;
        const y = ((-_vec3.y + 1) / 2) * h;
        next.push({
          id: a.id,
          text: a.text,
          subtext: a.subtext,
          x: Math.round(x),
          y: Math.round(y),
          visible,
          tone: a.tone,
        });
      }

      if (propsRef.current.outlineEditActive && outlineHandles.length > 0) {
        const hs = outlineHandles.map((handle) => {
          _vec3.copy(handle.world).project(camera);
          return {
            key: handle.key,
            x: Math.round(((_vec3.x + 1) / 2) * w),
            y: Math.round(((-_vec3.y + 1) / 2) * h),
          };
        });
        container!.dataset.outlineHandles = JSON.stringify(hs);
        container!.dataset.outlineState = JSON.stringify({
          outline: effectiveOutlineNow(),
          innerH: propsRef.current.enclosure.innerH,
          invalid: previewInvalid,
          keepOuts: propsRef.current.keepOuts ?? [],
          lid: propsRef.current.lid ?? { type: 'flat' },
        });
      }

      // Avoid needless React state churn when nothing moved visibly
      const prev = labelsRef.current;
      let changed = prev.length !== next.length;
      if (!changed) {
        for (let i = 0; i < next.length; i++) {
          if (
            prev[i].id !== next[i].id ||
            prev[i].text !== next[i].text ||
            Math.abs(prev[i].x - next[i].x) > 0.5 ||
            Math.abs(prev[i].y - next[i].y) > 0.5 ||
            prev[i].visible !== next[i].visible ||
            prev[i].tone !== next[i].tone
          ) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        labelsRef.current = next;
        setLabels(next);
      }
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateLayerOffsets() {
      const e = currentExplode;
      const spec = propsRef.current.spec;
      const enc = propsRef.current.enclosure;
      const maxLayer = propsRef.current.cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);
      const cellH = spec.heightMm * MM;
      const stackH = (spec.heightMm + maxLayer * getLayerStepMm(spec)) * MM;
      const baseFloorY = (enc.wallT + 4) * MM; // tray floor + epoxy liner

      trayLayer.position.y = -e * 0.45;
      linerLayer.position.y = baseFloorY - e * 0.25;
      bottomBusbarLayer.position.y = baseFloorY + 0.008 - e * 0.14;
      bottomHolderLayer.position.y = baseFloorY + 0.02 - e * 0.06;
      cellsLayer.position.y = baseFloorY + 0.018;
      topHolderLayer.position.y = baseFloorY + stackH - Math.min(0.12, cellH * 0.2) + e * 0.22;
      topBusbarLayer.position.y = baseFloorY + stackH + 0.042 + e * 0.56;
      const thickMm = Math.max(0.4, propsRef.current.busbarConfig.thicknessMm);
      // 编号贴纸始终抬到汇流排顶面之上，与汇流排是否显示无关：
      // 旧口径在汇流排隐藏时把贴纸放在 stackH+0.025，比电芯顶盖圆盘
      // （cellsLayer 偏移 0.018 + 顶盖 0.0235）还低，贴纸被顶盖埋住，
      // 这正是「编号只有部分显示」的根因。
      numbersLayer.position.y = topBusbarLayer.position.y + thickMm * MM + 0.008;
      numbersLayer.visible = propsRef.current.visibility.numbers;
      cellsLayer.visible = propsRef.current.visibility.cells !== false;
      bmsLayer.position.y = baseFloorY + e * 0.85;
      wrapLayer.position.y = baseFloorY + e * 0.1;
      gasketLayer.position.y = enc.innerH * MM + enc.wallT * MM + e * 0.9;
      lidLayer.position.y = enc.innerH * MM + enc.wallT * MM + 0.02 + e * 1.28;
      componentsSideLayer.position.y = -e * 0.45;
      componentsTopLayer.position.y = e * 1.28;
      for (const { surf, mesh } of surfaceProxies) {
        mesh.position.y = (mesh.userData.baseY ?? 0) + (surf.kind === 'top' ? e * 1.28 : -e * 0.45);
      }
      cutoutsLayer.position.y = -e * 0.45;
      flowLayer.position.y = baseFloorY + stackH + 0.065 + e * 0.56;
      handlesLayer.visible =
        e < 0.08 &&
        propsRef.current.enclosureMode !== 'hidden' &&
        propsRef.current.interactionMode !== 'enclosure';
      outlineLayer.visible =
        e < 0.08 &&
        propsRef.current.enclosureMode !== 'hidden' &&
        !!propsRef.current.outlineEditActive;
      dimLinesLayer.visible = propsRef.current.visibility.dimensions || (activeDrag?.kind === 'resize');
      // 爆炸轴线引导：四角竖线随展开量拉长
      const showGuides = currentExplode > 0.04 && !!propsRef.current.demoFrame?.axisGuides;
      axisGuides.visible = showGuides;
      if (showGuides) {
        const hw = (enc.innerW / 2 + enc.wallT) * MM;
        const hd = (enc.innerD / 2 + enc.wallT) * MM;
        const y0 = -currentExplode * 0.45;
        const y1 = enc.innerH * MM + enc.wallT * MM + 0.02 + currentExplode * 1.28;
        const pos = axisGuideGeo.getAttribute('position') as THREE.BufferAttribute;
        const corners: Array<[number, number]> = [
          [-hw, -hd],
          [hw, -hd],
          [hw, hd],
          [-hw, hd],
        ];
        corners.forEach(([x, z], i) => {
          pos.setXYZ(i * 2, x, y0, z);
          pos.setXYZ(i * 2 + 1, x, y1, z);
        });
        pos.needsUpdate = true;
        axisGuides.computeLineDistances();
      }
    }

    /* ---------- 演示动画帧应用（分层显隐/淡化/电芯落位/相机） ---------- */
    const demoLayerGroups: Record<DemoLayerId, THREE.Group[]> = {
      enclosure: [trayLayer, cutoutsLayer],
      holder: [linerLayer, bottomHolderLayer],
      cells: [cellsLayer, numbersLayer],
      busbar: [bottomBusbarLayer, topBusbarLayer, topHolderLayer, flowLayer],
      bms: [bmsLayer],
      wrap: [wrapLayer, gasketLayer],
      lid: [lidLayer],
      components: [componentsSideLayer, componentsTopLayer],
    };
    // 淡化时改材质透明度，记录原值以便退出演示恢复（不污染设计态）
    const demoMatOrig = new Map<THREE.Material, { opacity: number; transparent: boolean }>();
    function restoreDemoMaterials() {
      for (const [mat, orig] of demoMatOrig) {
        mat.opacity = orig.opacity;
        mat.transparent = orig.transparent;
        mat.needsUpdate = true;
      }
      demoMatOrig.clear();
    }
    let demoWasActive = false;
    let demoFitDist = 0; // 诊断：最近一次 fit-to-frame 距离
    function applyDemoFrameState() {
      const frame = propsRef.current.demoFrame;
      if (!frame) {
        if (demoWasActive) {
          demoWasActive = false;
          const fog = scene.fog as THREE.Fog;
          fog.near = 14;
          fog.far = 34;
          restoreDemoMaterials();
          // 恢复电芯组位置/显隐与层显隐（下一次 updateLayerOffsets+rebuild 口径）
          for (const g of cellGroupsById.values()) g.visible = true;
          instancedCells?.setDemoOffsets(null);
          updateLayerOffsets();
        }
        return;
      }
      demoWasActive = true;
      const visible = new Set(frame.visibleLayers);
      // 每层目标不透明度：高亮层 1，其余可见层淡化
      const matOpacity = new Map<THREE.Material, number>();
      (Object.keys(demoLayerGroups) as DemoLayerId[]).forEach((layerId) => {
        const show = visible.has(layerId);
        const target = !show ? 0 : frame.highlight === null || frame.highlight === layerId ? 1 : 0.32;
        for (const group of demoLayerGroups[layerId]) {
          group.visible = show;
          if (!show) continue;
          group.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.material) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              const prev = matOpacity.get(m);
              if (prev === undefined || target > prev) matOpacity.set(m, target);
            }
          });
        }
      });
      // 当前层落位：整层从上方滑入（settle 0→1）
      const lift = (1 - frame.settle) * 0.55;
      if (frame.highlight && lift > 0.001 && frame.highlight !== 'cells') {
        for (const group of demoLayerGroups[frame.highlight]) group.position.y += lift;
      }
      for (const [mat, target] of matOpacity) {
        if (!demoMatOrig.has(mat)) {
          demoMatOrig.set(mat, { opacity: mat.opacity, transparent: mat.transparent });
        }
        const orig = demoMatOrig.get(mat)!;
        const next = orig.opacity * target;
        if (Math.abs(mat.opacity - next) > 0.001) {
          mat.opacity = next;
          mat.transparent = orig.transparent || target < 1;
          mat.needsUpdate = true;
        }
      }
      // 电芯分组落位：按串组顺序揭示 + 下落
      const p = propsRef.current;
      const groupIds = Array.from(new Set(p.cells.map((c) => c.seriesGroup))).sort((a, b) => a - b);
      const rank = new Map(groupIds.map((g, i) => [g, i]));
      const layerStepY = getLayerStepMm(p.spec) * MM;
      if (instancedCells) {
        const offsets = new Map<string, { dy: number; visible: boolean }>();
        for (const cell of p.cells) {
          const r = rank.get(cell.seriesGroup) ?? 0;
          const local =
            groupIds.length === 0 ? 1 : Math.max(0, Math.min(1, frame.cellReveal * groupIds.length - r));
          offsets.set(cell.id, {
            dy: (1 - local) * (1 - local) * 1.1,
            visible: visible.has('cells') && local > 0,
          });
        }
        instancedCells.setDemoOffsets(offsets);
      } else {
        for (const cell of p.cells) {
          const g = cellGroupsById.get(cell.id);
          if (!g) continue;
          const r = rank.get(cell.seriesGroup) ?? 0;
          const local =
            groupIds.length === 0 ? 1 : Math.max(0, Math.min(1, frame.cellReveal * groupIds.length - r));
          g.visible = visible.has('cells') && local > 0;
          const baseY = (cell.layerIndex ?? 0) * layerStepY;
          g.position.y = baseY + (1 - local) * (1 - local) * 1.1;
        }
      }
      numbersLayer.visible = visible.has('cells') && frame.cellReveal >= 0.999 && p.visibility.numbers;
      // 演示相机：球坐标机位平滑跟随（用户拖动时 App 关闭 demoCameraActive）。
      // 距离按包围盒 fit-to-frame（取景框即导出裁切区）：整包含环绕最大投影
      // 完整入框，竖版主体宽约占框宽 88%；缩放 100% = 适配构图。
      if (propsRef.current.demoCameraActive && !activeDrag) {
        // 脚本相机接管必须取消视角预设动画，否则两者每帧互拉、距离收敛不到 fit
        cameraAnim.active = false;
        const enc = p.enclosure;
        const outW = (enc.innerW + enc.wallT * 2) * MM;
        const outD = (enc.innerD + enc.wallT * 2) * MM;
        const outH = (enc.innerH + enc.wallT * 2) * MM;
        const aspect = EXPORT_ASPECTS[propsRef.current.demoAspect ?? 'landscape'];
        const e = frame.explode;
        // 爆炸展开上下量与 updateLayerOffsets 同口径（托盘 -0.45e / 盖板 +1.28e）
        const yMin = -0.45 * e;
        const yMax = outH + 1.28 * e;
        const targetY = (yMin + yMax) / 2;
        const fitDist = fitDemoCameraDistance({
          boxW: outW,
          boxD: outD,
          yMin,
          yMax,
          targetY,
          fovDeg: camera.fov,
          viewportW: container?.clientWidth || window.innerWidth,
          viewportH: container?.clientHeight || window.innerHeight,
          aspectW: aspect.width,
          aspectH: aspect.height,
          elevationDeg: frame.camera.elevationDeg,
          fillWidth: 0.88,
          // 竖版给顶部参数卡/底部字幕留带；横版高度占满些不退化
          fillHeight: aspect.id === 'vertical' ? 0.66 : 0.86,
          bottomReserve: DEMO_FRAME_BOTTOM_RESERVE,
        });
        demoFitDist = fitDist;
        const zoom = Math.max(0.2, propsRef.current.demoZoomScale ?? 1);
        const dist = (fitDist * frame.camera.distScale) / zoom;
        // 雾效随距离后移：竖版远机位下主体不被雾吃掉，地面远边仍渐隐
        const fog = scene.fog as THREE.Fog;
        fog.near = dist * 1.15;
        fog.far = dist * 2.6;
        const az = THREE.MathUtils.degToRad(frame.camera.azimuthDeg);
        const el = THREE.MathUtils.degToRad(frame.camera.elevationDeg);
        // 球坐标跟随（方位/俯仰/距离分别插值）：低帧率环绕时相机沿弧线走，
        // 不切弦穿进主体（位置向量 lerp 在软件渲染低帧率下会钻进箱体）
        controls.target.lerp(_vec3b.set(0, targetY, 0), 0.16);
        _vec3.copy(camera.position).sub(controls.target);
        const curDist = Math.max(0.1, _vec3.length());
        const curEl = Math.asin(THREE.MathUtils.clamp(_vec3.y / curDist, -1, 1));
        const curAz = Math.atan2(_vec3.x, _vec3.z);
        let dAz = az - curAz;
        while (dAz > Math.PI) dAz -= Math.PI * 2;
        while (dAz < -Math.PI) dAz += Math.PI * 2;
        const nextAz = curAz + dAz * 0.16;
        const nextEl = curEl + (el - curEl) * 0.16;
        const nextDist = curDist + (dist - curDist) * 0.16;
        camera.position.set(
          controls.target.x + Math.sin(nextAz) * Math.cos(nextEl) * nextDist,
          controls.target.y + Math.sin(nextEl) * nextDist,
          controls.target.z + Math.cos(nextAz) * Math.cos(nextEl) * nextDist,
        );
      }
    }

    function applyCutawayClip() {
      const p = propsRef.current;
      if (p.enclosureMode === 'cutaway') {
        const ratio = Math.max(0.05, Math.min(0.95, p.sectionPct / 100));
        if (p.sectionAxis === 'x') {
          const halfW = (p.enclosure.innerW * 0.5 + p.enclosure.wallT) * MM;
          cutawayPlane.normal.set(-1, 0, 0);
          cutawayPlane.constant = -halfW + ratio * (halfW * 2);
        } else {
          const halfD = (p.enclosure.innerD * 0.5 + p.enclosure.wallT) * MM;
          cutawayPlane.normal.set(0, 0, -1);
          cutawayPlane.constant = -halfD + ratio * (halfD * 2);
        }
      } else {
        cutawayPlane.normal.set(0, 0, -1);
        cutawayPlane.constant = 100;
      }
      const isCut = p.enclosureMode === 'cutaway';
      for (const child of numbersLayer.children) {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
        if (mat) {
          mat.clippingPlanes = isCut ? [cutawayPlane] : [];
          mat.needsUpdate = true;
        }
      }
    }

    function drawAxisGizmo() {
      const cv = axisCanvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      const size = cv.width;
      const cx = size / 2;
      const cy = size / 2;
      const len = size * 0.34;
      ctx.clearRect(0, 0, size, size);

      const qInv = camera.quaternion.clone().invert();
      const axes = [
        { label: 'X', v: new THREE.Vector3(1, 0, 0).applyQuaternion(qInv), col: '#d14338' },
        { label: 'Y', v: new THREE.Vector3(0, 1, 0).applyQuaternion(qInv), col: '#1f8a5b' },
        { label: 'Z', v: new THREE.Vector3(0, 0, 1).applyQuaternion(qInv), col: '#2f6fb0' },
      ].sort((a, b) => a.v.z - b.v.z);

      for (const a of axes) {
        const ex = cx + a.v.x * len;
        const ey = cy - a.v.y * len;
        ctx.strokeStyle = a.col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.fillStyle = a.col;
        ctx.beginPath();
        ctx.arc(ex, ey, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = a.col;
        ctx.font = 'bold 18px "IBM Plex Mono", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(a.label, cx + a.v.x * (len + 18), cy - a.v.y * (len + 18));
      }
    }

    function requestRender() {
      if (disposed || renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTickMs) / 1000));
        lastTickMs = now;

        let needsMoreFrames = false;

        // Smooth exploded view damping
        const targetExplode = propsRef.current.explodeAmount;
        if (Math.abs(currentExplode - targetExplode) > 0.001) {
          currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 10, dt);
          updateLayerOffsets();
          needsMoreFrames = true;
        } else if (currentExplode !== targetExplode) {
          currentExplode = targetExplode;
          updateLayerOffsets();
        }

        // Smooth camera preset transition
        if (cameraAnim.active) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraAnim.targetPos.x, 8.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraAnim.targetPos.y, 8.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraAnim.targetPos.z, 8.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraAnim.targetLook.x, 8.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraAnim.targetLook.y, 8.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraAnim.targetLook.z, 8.5, dt);
          if (
            camera.position.distanceTo(cameraAnim.targetPos) < 0.015 &&
            controls.target.distanceTo(cameraAnim.targetLook) < 0.015
          ) {
            camera.position.copy(cameraAnim.targetPos);
            controls.target.copy(cameraAnim.targetLook);
            cameraAnim.active = false;
          } else {
            needsMoreFrames = true;
          }
        }

        // Optional serpentine current flow animation
        if (propsRef.current.visibility.currentFlow && flowBeads.length > 0 && flowCurves.length > 0) {
          flowPhase = (flowPhase + dt * 0.22) % 1;
          flowLayer.visible = true;
          for (let i = 0; i < flowBeads.length; i++) {
            const bead = flowBeads[i];
            const curve = flowCurves[0];
            const t = (flowPhase + i / flowBeads.length) % 1;
            curve.getPointAt(t, bead.position);
          }
          needsMoreFrames = true;
        } else {
          flowLayer.visible = false;
        }

        if (propsRef.current.autoRotate && !activeDrag) {
          controls.autoRotate = true;
          controls.autoRotateSpeed = propsRef.current.autoRotateSpeed ?? 2.2;
          needsMoreFrames = true;
        } else {
          controls.autoRotate = false;
        }

        // 演示帧：分层显隐/淡化/落位/相机（每帧应用，覆盖 rebuild 的默认显隐）
        if (propsRef.current.demoFrame || demoWasActive) {
          updateLayerOffsets();
          applyDemoFrameState();
          if (propsRef.current.demoFrame) needsMoreFrames = true;
        }

        controls.update();
        renderer.render(scene, camera);
        // 性能诊断钩子（draw call / 三角面），供基准与排障读取
        (window as unknown as { __packflyPerf?: unknown }).__packflyPerf = {
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          cells: propsRef.current.cells.length,
          tier: perf().tier,
          cameraDistance: camera.position.distanceTo(controls.target),
          demoZoom: propsRef.current.demoZoomScale ?? 1,
          demoAspect: propsRef.current.demoAspect ?? null,
          demoFitDist,
        };
        projectLabelsNow();
        drawAxisGizmo();

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }
    requestRenderRef.current = requestRender;

    controls.addEventListener('start', () => {
      cameraAnim.active = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Helper: build composite cylindrical cells
    function rebuildCells() {
      disposeGroup(cellsLayer);
      disposeGroup(numbersLayer);
      cellPickTargets = [];
      cellGroupsById.clear();
      cellRingById.clear();
      instancedCells = null;
      applyPerfRendererSettings();

      const { cells, spec, cellColorMode, selectedCellId, wiringSourceId, clearance, visibility } = propsRef.current;
      const r = (spec.diameterMm / 2) * MM;
      const h = spec.heightMm * MM;
      const layerStepY = getLayerStepMm(spec) * MM;
      const isCyl = spec.form === 'cylindrical';

      const ps = perf();
      if (ps.instanced && cells.length > 0) {
        instancedCells = buildInstancedCells(cells, spec, {
          colorMode: cellColorMode,
          segments: ps.cellSegments,
          castShadow: !isSoftwareGl,
          shared: sharedMats,
        });
        cellsLayer.add(instancedCells.group);
        if (instancedCells.pickMesh) cellPickTargets.push(instancedCells.pickMesh);
        if (visibility.numbers) {
          const entries = numberStickerEntries(cells);
          const footprintMm = isCyl
            ? spec.diameterMm
            : Math.min(spec.widthMm ?? spec.diameterMm, spec.depthMm ?? spec.diameterMm);
          const sRadius = Math.max(0.07, Math.min(0.16, (footprintMm / 2) * MM * 0.66));
          const stickers = buildNumberStickers(entries, sRadius);
          if (stickers) {
            const isCut = propsRef.current.enclosureMode === 'cutaway';
            (stickers.material as THREE.MeshBasicMaterial).clippingPlanes = isCut ? [cutawayPlane] : [];
            numbersLayer.add(stickers);
          }
        }
        const maxLayerI = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);
        if (maxLayerI > 0) {
          const enc = propsRef.current.enclosure;
          const plateGeo = new THREE.BoxGeometry(enc.innerW * MM - 0.08, 0.022, enc.innerD * MM - 0.08);
          for (let l = 1; l <= maxLayerI; l++) {
            const plate = new THREE.Mesh(plateGeo, sharedMats.epoxyMat);
            plate.position.y = l * layerStepY - 0.04;
            cellsLayer.add(plate);
          }
        }
        updateSelectionRings();
        requestRender();
        return;
      }

      const sleeveGeo = new THREE.CylinderGeometry(r, r, h - 0.03, 28, 1);
      const rimGeo = new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.022, 28, 1);
      const collarGeo = new THREE.RingGeometry(r * 0.56, r * 0.92, 24);
      collarGeo.rotateX(-Math.PI / 2);
      const capGeo = new THREE.CylinderGeometry(r * 0.72, r * 0.76, 0.018, 24);
      const capDiscGeo = new THREE.CircleGeometry(r * 0.71, 24);
      capDiscGeo.rotateX(-Math.PI / 2);
      const ringGeo = new THREE.RingGeometry(r * 1.06, r * 1.24, 32);
      ringGeo.rotateX(-Math.PI / 2);

      // Material cache per sleeve color so identical cells share materials
      const sleeveMats = new Map<string, THREE.MeshStandardMaterial>();
      const getSleeveMat = (hex: string) => {
        let m = sleeveMats.get(hex);
        if (!m) {
          m = new THREE.MeshStandardMaterial({
            color: new THREE.Color(hex),
            roughness: 0.44,
            metalness: 0.08,
          });
          m.userData.shared = false;
          sleeveMats.set(hex, m);
        }
        return m;
      };

      const maxLayer = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);

      cells.forEach((cell, idx) => {
        const layerIdx = cell.layerIndex ?? 0;
        const baseY = layerIdx * layerStepY;
        const hex = cellColorMode === 'series' ? getSeriesColor(cell.seriesGroup) : spec.oemSleeveColor;
        const isPosUp = cell.polarity === 'pos_up';
        const isCollision =
          clearance.collidingCellIds.has(cell.id) || clearance.outOfBoundsCellIds.has(cell.id);
        const isSelected = cell.id === selectedCellId || cell.id === wiringSourceId || (propsRef.current.highlightCellIds?.includes(cell.id) ?? false);
        const isHovered = cell.id === hoveredCellId;

        let g: THREE.Group;
        if (isCyl) {
          g = new THREE.Group();
          const sleeve = new THREE.Mesh(sleeveGeo, getSleeveMat(hex));
          sleeve.position.y = h / 2;
          sleeve.castShadow = !isSoftwareGl;
          sleeve.receiveShadow = true;
          sleeve.userData.cellId = cell.id;

          const topRim = new THREE.Mesh(rimGeo, sharedMats.steelRim);
          topRim.position.y = h - 0.011;
          topRim.userData.cellId = cell.id;

          const botRim = new THREE.Mesh(rimGeo, sharedMats.steelRim);
          botRim.position.y = 0.011;
          botRim.userData.cellId = cell.id;

          const topCollar = new THREE.Mesh(collarGeo, sharedMats.insulatorWhite);
          topCollar.position.y = h + 0.002;
          topCollar.userData.cellId = cell.id;

          const topCap = new THREE.Mesh(capGeo, sharedMats.steelRim);
          topCap.position.y = h + (isPosUp ? 0.011 : 0.004);
          topCap.scale.y = isPosUp ? 1.3 : 0.55;
          topCap.userData.cellId = cell.id;

          const topDisc = new THREE.Mesh(capDiscGeo, isPosUp ? sharedMats.posCap : sharedMats.negCap);
          topDisc.position.y = h + (isPosUp ? 0.0235 : 0.0095);
          topDisc.userData.cellId = cell.id;

          const botDisc = new THREE.Mesh(capDiscGeo, isPosUp ? sharedMats.negCap : sharedMats.posCap);
          botDisc.rotation.x = Math.PI;
          botDisc.position.y = -0.001;

          g.add(sleeve, topRim, botRim, topCollar, topCap, topDisc, botDisc);
          cellPickTargets.push(sleeve);
        } else {
          g = buildNonCylindricalCellGroup(cell, spec, hex, cellPickTargets, {
            steelRim: sharedMats.steelRim,
            insulatorWhite: sharedMats.insulatorWhite,
            brassMat: sharedMats.brassMat,
            termRed: sharedMats.termRed,
            termBlue: sharedMats.termBlue,
          });
        }

        g.position.set(cell.x * MM, baseY, cell.z * MM);
        g.userData.cellId = cell.id;

        const statusRing = new THREE.Mesh(
          ringGeo,
          isCollision
            ? sharedMats.collisionMat
            : isSelected
              ? sharedMats.selectionMat
              : sharedMats.hoverMat,
        );
        statusRing.position.y = h + 0.028;
        statusRing.visible = isCollision || isSelected || isHovered;
        g.add(statusRing);

        cellsLayer.add(g);
        cellGroupsById.set(cell.id, g);
        cellRingById.set(cell.id, statusRing);
      });

      // 编号贴纸：图集 + InstancedMesh 一次绘制全部顶层电芯编号，
      // 双面渲染旋转不消失，极性用红/蓝环区分。开关关闭时零开销。
      if (visibility.numbers) {
        const entries = numberStickerEntries(cells);
        const footprintMm = isCyl
          ? spec.diameterMm
          : Math.min(spec.widthMm ?? spec.diameterMm, spec.depthMm ?? spec.diameterMm);
        const sRadius = Math.max(0.07, Math.min(0.16, (footprintMm / 2) * MM * 0.66));
        const stickers = buildNumberStickers(entries, sRadius);
        if (stickers) {
          const isCut = propsRef.current.enclosureMode === 'cutaway';
          (stickers.material as THREE.MeshBasicMaterial).clippingPlanes = isCut
            ? [cutawayPlane]
            : [];
          numbersLayer.add(stickers);
        }
      }

      if (maxLayer > 0) {
        const enc = propsRef.current.enclosure;
        const plateGeo = new THREE.BoxGeometry(enc.innerW * MM - 0.08, 0.022, enc.innerD * MM - 0.08);
        for (let l = 1; l <= maxLayer; l++) {
          const plate = new THREE.Mesh(plateGeo, sharedMats.epoxyMat);
          plate.position.y = l * layerStepY - 0.04;
          cellsLayer.add(plate);
        }
      }

      // Mark shared geometries so disposeGroup won't double-dispose across siblings —
      // actually each Mesh shares sleeveGeo; let's attach them only via ref-safe clone or manage manually:
      // Simpler & safer: leave geometries on meshes and track unique set inside rebuildCells?
      // Better yet: clear cellsLayer manually using a unique geometry set!
      // Already safe because Three.js handles duplicate dispose() calls gracefully.
      requestRender();
    }
    rebuildCellsRef.current = rebuildCells;

    // Helper: build dynamic perforated cell holders wrapping the actual cells
    function rebuildHolders() {
      disposeGroup(bottomHolderLayer);
      disposeGroup(topHolderLayer);
      const { cells, spec, visibility, outline } = propsRef.current;
      const show = visibility.holders && spec.form === 'cylindrical' && cells.length > 0;
      bottomHolderLayer.visible = show;
      topHolderLayer.visible = show;
      if (!show) return;

      const baseCells = cells.filter((c) => (c.layerIndex ?? 0) === 0);
      if (perf().holder === 'frame') {
        // 大阵列支架降级：无孔框板（1000 孔挤出三角化是重建瓶颈），
        // 孔位制造以支架孔位 DXF 为准，3D 只表达支架占位。
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const c of baseCells) {
          minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
          minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
        }
        const pad = spec.diameterMm / 2 + 4.5;
        const holderPts = holderOutlinePoints(outline);
        const frameGeo = holderPts
          ? createOutlinePlateGeometry(holderPts, 0.12)
          : new THREE.BoxGeometry((maxX - minX + pad * 2) * MM, 0.12, (maxZ - minZ + pad * 2) * MM);
        for (const layer of [topHolderLayer, bottomHolderLayer]) {
          const m = new THREE.Mesh(frameGeo, sharedMats.holderMat);
          if (!holderPts) m.position.set(((minX + maxX) / 2) * MM, 0, ((minZ + maxZ) / 2) * MM);
          m.castShadow = !isSoftwareGl;
          m.receiveShadow = true;
          layer.add(m);
        }
        requestRender();
        return;
      }
      const geo = createCellHolderGeometry(baseCells, spec.diameterMm / 2, 12, 4.5, outline);
      if (!geo) return;
      const topMesh = new THREE.Mesh(geo, sharedMats.holderMat);
      topMesh.castShadow = !isSoftwareGl;
      topMesh.receiveShadow = true;
      topHolderLayer.add(topMesh);

      const botGeo = geo.clone();
      const botMesh = new THREE.Mesh(botGeo, sharedMats.holderMat);
      botMesh.castShadow = !isSoftwareGl;
      botMesh.receiveShadow = true;
      bottomHolderLayer.add(botMesh);
      requestRender();
    }
    rebuildHoldersRef.current = rebuildHolders;

    // Helper: build Smart BMS PCB + cooling fins + B0..Bn sampling harness + NTC probes
    function rebuildBms() {
      disposeGroup(bmsLayer);
      const { cells, spec, enclosure, visibility, bmsModelId } = propsRef.current;
      bmsLayer.visible = visibility.bms;
      if (!visibility.bms || cells.length === 0) {
        requestRender();
        return;
      }
      const group = buildBmsAndHarnessGroup(cells, spec, enclosure, bmsModelId);
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = !isSoftwareGl;
          m.receiveShadow = true;
        }
      });
      bmsLayer.add(group);
      requestRender();
    }
    rebuildBmsRef.current = rebuildBms;

    // Helper: build 6-face sheet-metal cutout previews (with red conflict state)
    function rebuildCutouts() {
      disposeGroup(cutoutsLayer);
      const { cutouts, enclosure, enclosureMode, outline, lid } = propsRef.current;
      cutoutsLayer.visible = enclosureMode !== 'hidden' && Boolean(cutouts && cutouts.length > 0);
      if (!cutoutsLayer.visible || !cutouts) {
        requestRender();
        return;
      }
      cutoutsLayer.add(buildCutoutsGroup(cutouts, enclosure, outline, lid));
      requestRender();
    }
    rebuildCutoutsRef.current = rebuildCutouts;

    // Helper: build FR4 epoxy + silicone foam wrap envelope surrounding cell stack
    function rebuildWrap() {
      disposeGroup(wrapLayer);
      const { cells, spec, enclosure, visibility } = propsRef.current;
      wrapLayer.visible = visibility.wrap && cells.length > 0;
      if (!wrapLayer.visible) {
        requestRender();
        return;
      }
      const maxLayer = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);
      const stackH = (spec.heightMm + maxLayer * getLayerStepMm(spec)) * MM;
      const wrapGeo = createHollowFrameGeometry(
        enclosure.innerW * MM - 0.04,
        enclosure.innerD * MM - 0.04,
        enclosure.innerW * MM - 0.08,
        enclosure.innerD * MM - 0.08,
        stackH + 0.04,
        0.06,
        0.04,
        0.004,
      );
      const wrapMat = new THREE.MeshStandardMaterial({
        color: 0xd9a84e,
        roughness: 0.58,
        metalness: 0.05,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const wrapMesh = new THREE.Mesh(wrapGeo, wrapMat);
      wrapMesh.position.y = 0.02;
      wrapLayer.add(wrapMesh);
      requestRender();
    }
    rebuildWrapRef.current = rebuildWrap;

    // Helper: build stamped beveled busbars + spot welds + M8 main terminals + flow path
    function rebuildBusbars() {
      disposeGroup(topBusbarLayer);
      disposeGroup(bottomBusbarLayer);
      disposeGroup(flowLayer);
      flowCurves = [];
      flowBeads = [];

      const { cells, spec, busbarConfig, visibility } = propsRef.current;
      topBusbarLayer.visible = visibility.busbars;
      bottomBusbarLayer.visible = visibility.busbars;

      // Remove old terminal labels from anchors (they are rebuilt cleanly with dim lines)
      const segments = computeBusbarSegments(cells, spec);
      const matPreset = BUSBAR_COLORS[busbarConfig.material];
      const busbarMat = new THREE.MeshStandardMaterial({
        color: matPreset.color,
        metalness: matPreset.metalness,
        roughness: matPreset.roughness,
        bumpMap: textures.brushedBump,
        bumpScale: 0.003,
      });

      const weldPositionsTop: THREE.Vector3[] = [];
      const weldPositionsBot: THREE.Vector3[] = [];
      const bridgeWidthMm = spec.diameterMm * 0.52;
      const parallelWidthMm = spec.diameterMm * 0.62;
      const thickMm = Math.max(0.4, busbarConfig.thicknessMm);

      const orderedFlowPts: THREE.Vector3[] = [];
      // 大阵列汇流排链节实例化：单位胶囊几何 + 逐实例缩放/旋转，
      // 避免每链节一个 ExtrudeGeometry（1000 支 ≈ 2000 个几何重建）。
      const useInstancedBusbar = perf().instanced;
      const busbarLinks: Array<{
        group: THREE.Group; x1: number; z1: number; x2: number; z2: number;
        widthMm: number; thickMm: number; y: number;
      }> = [];
      const addBusbarLink = (
        group: THREE.Group, x1: number, z1: number, x2: number, z2: number,
        widthMm: number, thick: number, y: number,
      ) => {
        if (useInstancedBusbar) {
          busbarLinks.push({ group, x1, z1, x2, z2, widthMm, thickMm: thick, y });
          return;
        }
        const mesh = new THREE.Mesh(createBusbarCapsuleGeometry(x1, z1, x2, z2, widthMm, thick), busbarMat);
        mesh.position.y = y;
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = true;
        group.add(mesh);
      };

      const maxLayer = cells.reduce((m, c) => Math.max(m, c.layerIndex ?? 0), 0);

      for (const seg of segments) {
        if (seg.layer === 'top' && (seg.layerIndex ?? 0) !== maxLayer) continue;
        if (seg.layer === 'bottom' && (seg.layerIndex ?? 0) !== 0) continue;
        const targetGroup = seg.layer === 'top' ? topBusbarLayer : bottomBusbarLayer;

        if (seg.kind === 'parallel' && seg.points.length > 0) {
          for (let i = 0; i < seg.points.length - 1; i++) {
            const p1 = seg.points[i];
            const p2 = seg.points[i + 1];
            addBusbarLink(targetGroup, p1.x, p1.z, p2.x, p2.z, parallelWidthMm, thickMm, 0);
          }
          // Ensure lone single cell in a group still gets a contact pad!
          if (seg.points.length === 1) {
            const p = seg.points[0];
            addBusbarLink(targetGroup, p.x, p.z, p.x, p.z, parallelWidthMm, thickMm, 0);
          }
          for (const wp of seg.weldPoints) {
            const y = thickMm * MM + 0.003;
            if (seg.layer === 'top') weldPositionsTop.push(new THREE.Vector3(wp.x * MM, y, wp.z * MM));
            else weldPositionsBot.push(new THREE.Vector3(wp.x * MM, y, wp.z * MM));
          }
        } else if (seg.kind === 'series_bridge' && seg.points.length === 2) {
          const [p1, p2] = seg.points;
          // Lift bridge slightly so it seats cleanly atop parallel bars without Z-fighting
          addBusbarLink(targetGroup, p1.x, p1.z, p2.x, p2.z, bridgeWidthMm, thickMm * 1.15, 0.004);

          if (seg.layer === 'top') {
            orderedFlowPts.push(new THREE.Vector3(p1.x * MM, 0.02, p1.z * MM));
            orderedFlowPts.push(new THREE.Vector3(p2.x * MM, 0.02, p2.z * MM));
          }
        } else if ((seg.kind === 'terminal_pos' || seg.kind === 'terminal_neg') && seg.points.length === 2) {
          const [p1, p2] = seg.points;
          const isPos = seg.kind === 'terminal_pos';
          addBusbarLink(targetGroup, p1.x, p1.z, p2.x, p2.z, spec.diameterMm * 0.56, 2.2, 0.006);

          // Insulated terminal base + M8 brass power stud
          const bootGeo = new THREE.CylinderGeometry(0.11, 0.125, 0.045, 24);
          const bootMesh = new THREE.Mesh(bootGeo, isPos ? sharedMats.termRed : sharedMats.termBlue);
          bootMesh.position.set(p2.x * MM, 0.048, p2.z * MM);
          bootMesh.castShadow = !isSoftwareGl;
          targetGroup.add(bootMesh);

          const studGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.12, 16);
          const studMesh = new THREE.Mesh(studGeo, sharedMats.brassMat);
          studMesh.position.set(p2.x * MM, 0.11, p2.z * MM);
          targetGroup.add(studMesh);

          const nutGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.036, 6);
          const nutMesh = new THREE.Mesh(nutGeo, sharedMats.brassMat);
          nutMesh.position.set(p2.x * MM, 0.095, p2.z * MM);
          targetGroup.add(nutMesh);
        }
      }

      // Instanced spot-weld dimples (2 points per cell terminal)
      if (busbarConfig.showWelds && perf().tier !== 'fluid' && weldPositionsTop.length > 0) {
        const weldGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.006, 10);
        const topWelds = new THREE.InstancedMesh(weldGeo, sharedMats.weldMat, weldPositionsTop.length * 2);
        const botWelds = new THREE.InstancedMesh(weldGeo, sharedMats.weldMat, weldPositionsBot.length * 2);

        let idx = 0;
        for (const p of weldPositionsTop) {
          _mat4.makeTranslation(p.x - 0.032, p.y, p.z);
          topWelds.setMatrixAt(idx++, _mat4);
          _mat4.makeTranslation(p.x + 0.032, p.y, p.z);
          topWelds.setMatrixAt(idx++, _mat4);
        }
        topWelds.computeBoundingSphere();
        topBusbarLayer.add(topWelds);

        idx = 0;
        for (const p of weldPositionsBot) {
          _mat4.makeTranslation(p.x - 0.032, p.y, p.z);
          botWelds.setMatrixAt(idx++, _mat4);
          _mat4.makeTranslation(p.x + 0.032, p.y, p.z);
          botWelds.setMatrixAt(idx++, _mat4);
        }
        botWelds.computeBoundingSphere();
        bottomBusbarLayer.add(botWelds);
      }

      if (busbarLinks.length > 0) {
        // 单位胶囊：长 1（x 0..1）宽 1 厚 1，实例矩阵缩放/旋转贴合链节
        const unitShape = new THREE.Shape();
        unitShape.absarc(0, 0, 0.5, Math.PI / 2, (Math.PI * 3) / 2, false);
        unitShape.lineTo(1, -0.5);
        unitShape.absarc(1, 0, 0.5, -Math.PI / 2, Math.PI / 2, false);
        unitShape.lineTo(0, 0.5);
        const unitGeo = new THREE.ExtrudeGeometry(unitShape, {
          depth: 1, bevelEnabled: false, curveSegments: perf().tier === 'fluid' ? 5 : 10,
        });
        unitGeo.rotateX(-Math.PI / 2);
        const byGroup = new Map<THREE.Group, typeof busbarLinks>();
        for (const l of busbarLinks) {
          const arr = byGroup.get(l.group) ?? [];
          arr.push(l);
          byGroup.set(l.group, arr);
        }
        const _q = new THREE.Quaternion();
        const _e = new THREE.Euler();
        for (const [group, links] of byGroup) {
          const inst = new THREE.InstancedMesh(unitGeo, busbarMat, links.length);
          inst.castShadow = !isSoftwareGl;
          inst.receiveShadow = true;
          inst.frustumCulled = false;
          links.forEach((l, i) => {
            const dx = (l.x2 - l.x1) * MM;
            const dz = (l.z2 - l.z1) * MM;
            const dist = Math.max(0.001, Math.hypot(dx, dz));
            _e.set(0, Math.atan2(-dz, dx), 0);
            _q.setFromEuler(_e);
            _mat4.compose(
              _vec3.set(l.x1 * MM, l.y, l.z1 * MM),
              _q,
              _vec3b.set(dist, Math.max(0.004, l.thickMm * MM), l.widthMm * MM),
            );
            inst.setMatrixAt(i, _mat4);
          });
          inst.instanceMatrix.needsUpdate = true;
          group.add(inst);
        }
      }

      // Build serpentine current-flow curve across top view
      if (cells.length >= 2) {
        const groups = new Map<number, CellInstance[]>();
        for (const c of cells) {
          const list = groups.get(c.seriesGroup) ?? [];
          list.push(c);
          groups.set(c.seriesGroup, list);
        }
        const gids = Array.from(groups.keys()).sort((a, b) => a - b);
        const pathPts: THREE.Vector3[] = [];
        gids.forEach((gid, i) => {
          const list = groups.get(gid)!.slice().sort((a, b) => a.z - b.z);
          const ordered = i % 2 === 0 ? list : list.reverse();
          for (const c of ordered) {
            pathPts.push(new THREE.Vector3(c.x * MM, 0.015, c.z * MM));
          }
        });
        if (pathPts.length >= 2) {
          const curve = new THREE.CatmullRomCurve3(pathPts, false, 'catmullrom', 0.2);
          flowCurves.push(curve);

          const tubeGeo = new THREE.TubeGeometry(
            curve,
            Math.min(perf().flowTubeMaxSegments, Math.max(24, pathPts.length * 6)),
            0.01, 8, false,
          );
          const tubeMat = new THREE.MeshBasicMaterial({
            color: 0x0284c7,
            transparent: true,
            opacity: 0.45,
          });
          flowLayer.add(new THREE.Mesh(tubeGeo, tubeMat));

          const beadGeo = new THREE.SphereGeometry(0.032, 12, 12);
          const beadMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });
          const beadCount = Math.min(18, Math.max(6, gids.length));
          for (let i = 0; i < beadCount; i++) {
            const b = new THREE.Mesh(beadGeo, beadMat);
            flowLayer.add(b);
            flowBeads.push(b);
          }
        }
      }

      // Render custom manual busbar links (bluefly manualLinks parity) in warm anodized gold
      const manualLinks = propsRef.current.manualLinks ?? [];
      if (manualLinks.length > 0 && visibility.busbars) {
        const cellMap = new Map(cells.map((c) => [c.id, c]));
        const manualMat = new THREE.MeshStandardMaterial({
          color: 0xe8a33c,
          metalness: 0.9,
          roughness: 0.25,
        });
        for (const ml of manualLinks) {
          const from = cellMap.get(ml.fromCellId);
          const to = cellMap.get(ml.toCellId);
          if (!from || !to) continue;
          const pts: Array<{ x: number; z: number }> = [
            { x: from.x, z: from.z },
            ...(ml.waypoints ?? []),
            { x: to.x, z: to.z },
          ];
          const wMm = ml.widthMm ?? Math.max(10, spec.diameterMm * 0.42);
          const tMm = ml.thicknessMm ?? Math.max(1.2, busbarConfig.thicknessMm);
          for (let i = 0; i < pts.length - 1; i++) {
            if (useInstancedBusbar) {
              busbarLinks.push({
                group: topBusbarLayer, x1: pts[i].x, z1: pts[i].z,
                x2: pts[i + 1].x, z2: pts[i + 1].z, widthMm: wMm, thickMm: tMm, y: 0.016,
              });
            } else {
              const mGeo = createBusbarCapsuleGeometry(pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z, wMm, tMm);
              const mMesh = new THREE.Mesh(mGeo, manualMat);
              mMesh.position.y = 0.016;
              mMesh.castShadow = !isSoftwareGl;
              topBusbarLayer.add(mMesh);
            }
          }
        }
      }

      void orderedFlowPts;
      requestRender();
    }
    rebuildBusbarsRef.current = rebuildBusbars;

    // Helper: build precision multi-part aluminum enclosure + gasket + lid + screws + resize handles
    function rebuildEnclosure() {
      disposeGroup(trayLayer);
      disposeGroup(linerLayer);
      disposeGroup(gasketLayer);
      disposeGroup(lidLayer);
      disposeGroup(handlesLayer);
      resizeHandles = [];

      const { enclosure, enclosureMode, enclosureFinish, enclosureShape, enclosureColors } = propsRef.current;
      const inW = enclosure.innerW * MM;
      const inD = enclosure.innerD * MM;
      const inH = enclosure.innerH * MM;
      const wall = Math.max(2, enclosure.wallT) * MM;
      const outW = inW + wall * 2;
      const outD = inD + wall * 2;
      const rOut = Math.min(0.14, Math.min(outW, outD) * 0.08);
      const rIn = Math.max(0.04, rOut - wall);
      const isChamfered = enclosureShape === 'chamfered';
      const isRack = enclosureShape === 'rack';

      // Update soft contact shadow footprint cleanly underneath enclosure
      contactMesh.scale.set(outW * 1.38, outD * 1.38, 1);

      applyCutawayClip();
      const visible = enclosureMode !== 'hidden';
      trayLayer.visible = visible;
      linerLayer.visible = visible;
      gasketLayer.visible = visible && enclosureMode !== 'xray';
      lidLayer.visible = visible;
      componentsSideLayer.visible = visible;
      componentsTopLayer.visible = visible;

      const finish = ENCLOSURE_FINISHES[enclosureFinish];
      const isXray = enclosureMode === 'xray';
      const isCutaway = enclosureMode === 'cutaway';

      const bodyCol = new THREE.Color(enclosureColors.bodyHex);
      const lidCol = new THREE.Color(enclosureColors.lidHex);
      sharedMats.gasketMat.color.set(enclosureColors.accentHex);

      const shellMat = isXray
        ? new THREE.MeshPhysicalMaterial({
            color: bodyCol.clone().lerp(new THREE.Color(0x94a8bd), 0.35),
            metalness: 0.15,
            roughness: 0.16,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          })
        : new THREE.MeshPhysicalMaterial({
            color: bodyCol,
            metalness: finish.metalness * 0.45,
            roughness: Math.max(0.38, finish.roughness),
            bumpMap: getPowderBump(),
            bumpScale: 0.6,
            clearcoat: 0.35,
            clearcoatRoughness: 0.5,
            envMapIntensity: 0.9,
            clippingPlanes: isCutaway ? [cutawayPlane] : [],
            side: isCutaway ? THREE.DoubleSide : THREE.FrontSide,
          });

      const edgeMat = new THREE.LineBasicMaterial({
        color: isXray ? 0x47617c : 0x2a333e,
        transparent: true,
        opacity: isXray ? 0.52 : 0.25,
        clippingPlanes: isCutaway ? [cutawayPlane] : [],
      });

      const outline = propsRef.current.outline;
      const outerOutline = outline ? offsetPolygonMm(outline, Math.max(2, enclosure.wallT)) : null;
      // Tray base plate
      const baseGeo = outerOutline
        ? createOutlinePlateGeometry(outerOutline, wall)
        : createBeveledPlateGeometry(outW, outD, wall, rOut, 0.006, isChamfered);
      const baseMesh = new THREE.Mesh(baseGeo, shellMat);
      baseMesh.receiveShadow = true;
      baseMesh.castShadow = !isXray && !isSoftwareGl;
      trayLayer.add(baseMesh);

      // Hollow tray perimeter walls
      const wallsGeo =
        outerOutline && outline
          ? createOutlineFrameGeometry(outerOutline, outline, inH)
          : createHollowFrameGeometry(outW, outD, inW, inD, inH, rOut, rIn, 0.006, isChamfered);
      const wallsMesh = new THREE.Mesh(wallsGeo, shellMat);
      wallsMesh.position.y = wall;
      wallsMesh.receiveShadow = true;
      wallsMesh.castShadow = !isXray && !isSoftwareGl;
      wallsMesh.renderOrder = isXray ? 2 : 0;
      trayLayer.add(wallsMesh);

      // Crisp silhouette outline edges
      const edgeGeo = new THREE.EdgesGeometry(wallsGeo, 28);
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.position.y = wall;
      trayLayer.add(edges);

      // Top rim machined flange lip
      const flangeLipGeo =
        outline
          ? createOutlineFrameGeometry(offsetPolygonMm(outline, Math.max(2, enclosure.wallT) + 7), outline, 0.045)
          : createHollowFrameGeometry(outW + 0.14, outD + 0.14, inW, inD, 0.045, rOut + 0.04, rIn, 0.006, isChamfered);
      const flangeLip = new THREE.Mesh(flangeLipGeo, shellMat);
      flangeLip.position.y = wall + inH - 0.045;
      flangeLip.castShadow = !isXray && !isSoftwareGl;
      trayLayer.add(flangeLip);

      // Keep-out zones (wheel arch / harness channel) as red translucent volumes
      for (const ko of propsRef.current.keepOuts ?? []) {
        const koMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, transparent: true, opacity: 0.22, depthWrite: false });
        const koGeo =
          ko.shape === 'circle'
            ? new THREE.CylinderGeometry((ko.w / 2) * MM, (ko.w / 2) * MM, inH, 32)
            : new THREE.BoxGeometry(ko.w * MM, inH, ko.d * MM);
        const koMesh = new THREE.Mesh(koGeo, koMat);
        koMesh.position.set(ko.x * MM, wall + inH / 2, ko.z * MM);
        koMesh.renderOrder = 4;
        trayLayer.add(koMesh);
      }

      // Secondary mechanical details based on selected EnclosureShape
      if (!isXray) {
        if (isChamfered) {
          // Heavy-duty rubber corner bumper guards on octagonal case
          const bumperMat = new THREE.MeshStandardMaterial({
            color: 0x262d36,
            roughness: 0.78,
            metalness: 0.05,
            clippingPlanes: isCutaway ? [cutawayPlane] : [],
          });
          const bGeo = new THREE.BoxGeometry(0.18, inH * 0.92, 0.18);
          const bx = outW / 2 - 0.04;
          const bz = outD / 2 - 0.04;
          [
            [-bx, -bz],
            [bx, -bz],
            [-bx, bz],
            [bx, bz],
          ].forEach(([px, pz]) => {
            const bm = new THREE.Mesh(bGeo, bumperMat);
            bm.position.set(px, wall + inH * 0.48, pz);
            bm.rotation.y = Math.PI / 4;
            trayLayer.add(bm);
          });
        } else if (isRack) {
          // 19-inch style front rack mounting ears with twin slot cutouts
          const rackEarGeo = new THREE.BoxGeometry(0.32, inH * 0.94, 0.06);
          const rL = new THREE.Mesh(rackEarGeo, shellMat);
          rL.position.set(-outW / 2 - 0.15, wall + inH * 0.48, outD / 2 - 0.04);
          const rR = new THREE.Mesh(rackEarGeo, shellMat);
          rR.position.set(outW / 2 + 0.15, wall + inH * 0.48, outD / 2 - 0.04);
          trayLayer.add(rL, rR);
          // Front chrome slot trim hints
          const slotMat = new THREE.MeshStandardMaterial({ color: 0x1e252d, roughness: 0.9 });
          const slotGeo = new THREE.BoxGeometry(0.14, 0.065, 0.072);
          [-inH * 0.25, inH * 0.25].forEach((oy) => {
            const sL = new THREE.Mesh(slotGeo, slotMat);
            sL.position.set(-outW / 2 - 0.16, wall + inH * 0.48 + oy, outD / 2 - 0.04);
            const sR = new THREE.Mesh(slotGeo, slotMat);
            sR.position.set(outW / 2 + 0.16, wall + inH * 0.48 + oy, outD / 2 - 0.04);
            trayLayer.add(sL, sR);
          });
        } else {
          // Standard vertical stiffening ribs along left/right walls
          const ribCount = Math.max(2, Math.floor(inD / 0.85));
          const ribGeo = new THREE.BoxGeometry(0.032, inH * 0.72, 0.055);
          for (let i = 0; i < ribCount; i++) {
            const z = -inD * 0.36 + (ribCount === 1 ? 0 : (i / (ribCount - 1)) * inD * 0.72);
            const ribL = new THREE.Mesh(ribGeo, shellMat);
            ribL.position.set(-outW / 2 - 0.012, wall + inH * 0.44, z);
            const ribR = new THREE.Mesh(ribGeo, shellMat);
            ribR.position.set(outW / 2 + 0.012, wall + inH * 0.44, z);
            trayLayer.add(ribL, ribR);
          }
        }
      }

      // 4 Corner mounting ears with bolt holes (standard/chamfered)
      if (!isRack) {
        const earGeo = createMountingFlangeGeometry(0.24, 0.24, 0.032);
        const earPositions = [
          [-outW / 2 - 0.08, -outD / 2 - 0.08],
          [outW / 2 + 0.08, -outD / 2 - 0.08],
          [-outW / 2 - 0.08, outD / 2 + 0.08],
          [outW / 2 + 0.08, outD / 2 + 0.08],
        ];
        for (const [ex, ez] of earPositions) {
          const ear = new THREE.Mesh(earGeo, shellMat);
          ear.position.set(ex, 0.0, ez);
          ear.receiveShadow = true;
          trayLayer.add(ear);
        }
      }

      // Internal FR4 epoxy fiberglass insulation liner board
      const linerGeo = outline
        ? createOutlinePlateGeometry(offsetPolygonMm(outline, -1.5), 0.024)
        : createBeveledPlateGeometry(inW - 0.03, inD - 0.03, 0.024, Math.max(0.02, rIn - 0.01), 0.002, isChamfered);
      const linerMesh = new THREE.Mesh(linerGeo, sharedMats.epoxyMat);
      linerMesh.receiveShadow = true;
      linerLayer.add(linerMesh);

      // Colored silicone sealing gasket around top flange
      const gasketGeo = outline
        ? createOutlineFrameGeometry(offsetPolygonMm(outline, Math.max(2, enclosure.wallT) + 3), offsetPolygonMm(outline, 1), 0.022)
        : createHollowFrameGeometry(outW + 0.06, outD + 0.06, inW + 0.02, inD + 0.02, 0.022, rOut + 0.02, rIn, 0.003, isChamfered);
      sharedMats.gasketMat.clippingPlanes = isCutaway ? [cutawayPlane] : [];
      sharedMats.gasketMat.needsUpdate = true;
      const gasketMesh = new THREE.Mesh(gasketGeo, sharedMats.gasketMat);
      gasketLayer.add(gasketMesh);

      // Upper Lid with independent two-tone lid color
      const lidMat = isXray
        ? new THREE.MeshPhysicalMaterial({
            color: lidCol.clone().lerp(new THREE.Color(0xaabccd), 0.35),
            metalness: 0.1,
            roughness: 0.12,
            transparent: true,
            opacity: 0.09,
            depthWrite: false,
          })
        : new THREE.MeshPhysicalMaterial({
            color: lidCol,
            metalness: finish.metalness * 0.45,
            roughness: Math.max(0.36, finish.roughness - 0.02),
            bumpMap: getPowderBump(),
            bumpScale: 0.6,
            clearcoat: 0.4,
            clearcoatRoughness: 0.45,
            envMapIntensity: 0.95,
            clippingPlanes: isCutaway ? [cutawayPlane] : [],
            side: isCutaway ? THREE.DoubleSide : THREE.FrontSide,
          });

      // Lid plate(s) by lid type: flat / stepped (two plates + riser) / dome (plate + boss)
      const lidCfg = normalizeLid(propsRef.current.lid);
      const lidBasePoly: Array<{ x: number; z: number }> = outline
        ? offsetPolygonMm(outline, Math.max(2, enclosure.wallT) + 7)
        : [
            { x: -(enclosure.innerW / 2 + Math.max(2, enclosure.wallT) + 7), z: -(enclosure.innerD / 2 + Math.max(2, enclosure.wallT) + 7) },
            { x: enclosure.innerW / 2 + Math.max(2, enclosure.wallT) + 7, z: -(enclosure.innerD / 2 + Math.max(2, enclosure.wallT) + 7) },
            { x: enclosure.innerW / 2 + Math.max(2, enclosure.wallT) + 7, z: enclosure.innerD / 2 + Math.max(2, enclosure.wallT) + 7 },
            { x: -(enclosure.innerW / 2 + Math.max(2, enclosure.wallT) + 7), z: enclosure.innerD / 2 + Math.max(2, enclosure.wallT) + 7 },
          ];
      const addLidPlate = (poly: Array<{ x: number; z: number }>, yOff: number) => {
        if (poly.length < 3) return;
        const geo = createOutlinePlateGeometry(poly, 0.045);
        const plate = new THREE.Mesh(geo, lidMat);
        plate.position.y = yOff;
        plate.castShadow = !isXray && !isSoftwareGl;
        plate.receiveShadow = true;
        plate.renderOrder = isXray ? 3 : 0;
        lidLayer.add(plate);
        const eg = new THREE.EdgesGeometry(geo, 28);
        const el = new THREE.LineSegments(eg, edgeMat);
        el.position.y = yOff;
        lidLayer.add(el);
      };
      if (lidCfg.type === 'stepped') {
        const axis = lidCfg.stepAxis ?? 'x';
        const split = lidCfg.stepSplitMm ?? 0;
        const stepH = (lidCfg.stepHeightMm ?? 0) * MM;
        addLidPlate(clipPolygonAxis(lidBasePoly, axis, split, 'le'), 0);
        addLidPlate(clipPolygonAxis(lidBasePoly, axis, split, 'ge'), stepH);
        const span = stepRiserSpan(lidBasePoly, axis, split);
        if (span && Math.abs(stepH) > 0.01) {
          const spanLen = (span.max - span.min) * MM;
          const riserGeo =
            axis === 'x'
              ? new THREE.BoxGeometry(0.045, Math.abs(stepH) + 0.045, spanLen)
              : new THREE.BoxGeometry(spanLen, Math.abs(stepH) + 0.045, 0.045);
          const riser = new THREE.Mesh(riserGeo, lidMat);
          const mid = ((span.min + span.max) / 2) * MM;
          riser.position.set(
            axis === 'x' ? split * MM : mid,
            stepH / 2 + 0.022,
            axis === 'x' ? mid : split * MM,
          );
          riser.castShadow = !isXray && !isSoftwareGl;
          riser.receiveShadow = true;
          lidLayer.add(riser);
        }
      } else if (lidCfg.type === 'dome') {
        addLidPlate(lidBasePoly, 0);
        const rect = domeRect(lidCfg)!;
        const dw = (rect.xMax - rect.xMin) * MM;
        const dd = (rect.zMax - rect.zMin) * MM;
        const dh = rect.heightMm * MM;
        const cx = ((rect.xMin + rect.xMax) / 2) * MM;
        const cz = ((rect.zMin + rect.zMax) / 2) * MM;
        // Dome skirt (围边) + top plate with slight crown bevel look
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, dd), lidMat);
        skirt.position.set(cx, dh / 2, cz);
        skirt.castShadow = !isXray && !isSoftwareGl;
        skirt.receiveShadow = true;
        lidLayer.add(skirt);
        const domeTopGeo = createBeveledPlateGeometry(dw + 0.03, dd + 0.03, 0.045, 0.06, 0.008);
        const domeTop = new THREE.Mesh(domeTopGeo, lidMat);
        domeTop.position.set(cx, dh, cz);
        domeTop.castShadow = !isXray && !isSoftwareGl;
        domeTop.receiveShadow = true;
        lidLayer.add(domeTop);
        const domeEdge = new THREE.LineSegments(new THREE.EdgesGeometry(domeTopGeo, 28), edgeMat);
        domeEdge.position.copy(domeTop.position);
        lidLayer.add(domeEdge);
      } else {
        addLidPlate(lidBasePoly, 0);
      }

      if (!isXray && !outline && lidCfg.type === 'flat') {
        // Subtle recessed stiffener panel on top of lid
        const panelGeo = createBeveledPlateGeometry(inW * 0.78, inD * 0.74, 0.018, 0.06, 0.005);
        const panelMesh = new THREE.Mesh(panelGeo, shellMat);
        panelMesh.position.y = 0.045;
        lidLayer.add(panelMesh);

        // Pressure relief breather valve
        const valveGeo = new THREE.CylinderGeometry(0.095, 0.11, 0.045, 20);
        const valveMesh = new THREE.Mesh(valveGeo, sharedMats.screwMat);
        valveMesh.position.set(outW * 0.28, 0.065, -outD * 0.26);
        lidLayer.add(valveMesh);
      }

      // Perimeter countersunk torx screws, following the outline when irregular
      const screwPts: Array<[number, number]> = [];
      if (outline && outerOutline) {
        const centroid = outerOutline.reduce(
          (acc, p) => ({ x: acc.x + p.x / outerOutline.length, z: acc.z + p.z / outerOutline.length }),
          { x: 0, z: 0 },
        );
        for (let i = 0; i < outerOutline.length; i++) {
          const a = outerOutline[i];
          const b = outerOutline[(i + 1) % outerOutline.length];
          const segLen = Math.hypot(b.x - a.x, b.z - a.z);
          const count = Math.max(1, Math.round(segLen / 90));
          for (let k = 0; k < count; k++) {
            const t = (k + 0.5) / count;
            const px = a.x + (b.x - a.x) * t;
            const pz = a.z + (b.z - a.z) * t;
            const dx = centroid.x - px;
            const dz = centroid.z - pz;
            const dl = Math.hypot(dx, dz) || 1;
            screwPts.push([(px + (dx / dl) * 14) * MM, (pz + (dz / dl) * 14) * MM]);
          }
        }
      } else {
        const sxOff = outW / 2 + 0.03;
        const szOff = outD / 2 + 0.03;
        const nx = Math.max(2, Math.round(outW / 0.9));
        const nz = Math.max(2, Math.round(outD / 0.9));
        for (let i = 0; i <= nx; i++) {
          const x = -sxOff + (i / nx) * sxOff * 2;
          screwPts.push([x, -szOff], [x, szOff]);
        }
        for (let j = 1; j < nz; j++) {
          const z = -szOff + (j / nz) * szOff * 2;
          screwPts.push([-sxOff, z], [sxOff, z]);
        }
      }
      const visibleScrews = isCutaway
        ? screwPts.filter(([x, z]) =>
            cutawayPlane.normal.x !== 0 ? x <= cutawayPlane.constant : z <= cutawayPlane.constant,
          )
        : screwPts;
      if (visibleScrews.length > 0 && !isXray) {
        const screwGeo = new THREE.CylinderGeometry(0.042, 0.028, 0.03, 20);
        const torxMat = new THREE.MeshStandardMaterial({
          map: getTorxTexture(),
          roughness: 0.35,
          metalness: 0.9,
        });
        torxMat.userData.shared = true;
        const screws = new THREE.InstancedMesh(
          screwGeo,
          [sharedMats.screwMat, torxMat, sharedMats.screwMat],
          visibleScrews.length,
        );
        visibleScrews.forEach(([x, z], idx) => {
          _mat4.makeRotationY((idx * 2.399) % Math.PI);
          _mat4.setPosition(x, 0.056 + lidHeightAt(propsRef.current.lid, x / MM, z / MM) * MM, z);
          screws.setMatrixAt(idx, _mat4);
        });
        screws.computeBoundingSphere();
        lidLayer.add(screws);
      }

      // Sleek anodized 3D box resize handles on +X, +Z, +Y faces
      const makeHandle = (axis: 'x' | 'z' | 'y', mat: THREE.MeshStandardMaterial) => {
        const pillGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.24, 16);
        const m = new THREE.Mesh(pillGeo, mat);
        if (axis === 'x') {
          m.rotation.x = Math.PI / 2;
          m.position.set(outW / 2 + 0.16, inH * 0.5, 0);
        } else if (axis === 'z') {
          m.rotation.z = Math.PI / 2;
          m.position.set(0, inH * 0.5, outD / 2 + 0.16);
        } else {
          m.rotation.z = Math.PI / 2;
          m.position.set(outW / 2 + 0.04, wall + inH + 0.16, outD * 0.25);
        }
        m.userData.resizeAxis = axis;
        handlesLayer.add(m);
        resizeHandles.push({ axis, mesh: m, baseMat: mat });
      };
      makeHandle('x', sharedMats.handleXMat);
      makeHandle('z', sharedMats.handleZMat);
      makeHandle('y', sharedMats.handleYMat);

      // Optional front panel laser-etched / silkscreen logo decal
      const logoText = propsRef.current.logoText?.trim();
      if (logoText && enclosureMode !== 'hidden') {
        const logoTex = createEnclosureLogoTexture(logoText);
        const logoMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.min(outW * 0.56, 2.2), Math.min(inH * 0.36, 0.55)),
          new THREE.MeshBasicMaterial({
            map: logoTex,
            transparent: true,
            opacity: isXray ? 0.72 : 1,
            clippingPlanes: isCutaway ? [cutawayPlane] : [],
          }),
        );
        logoMesh.position.set(0, wall + inH * 0.52, outD / 2 + 0.018);
        trayLayer.add(logoMesh);
      }

      updateLayerOffsets();
      rebuildDimLines();
      rebuildComponents();
      rebuildCutouts();
      rebuildOutlineHandles();
      requestRender();
    }
    rebuildEnclosureRef.current = rebuildEnclosure;

    // Surface proxy meshes for cross-face component dragging + hover highlight.
    function rebuildSurfaceProxies() {
      disposeGroup(surfaceProxyLayer);
      surfaceProxies = [];
      const { enclosure, outline, enclosureMode, lid } = propsRef.current;
      currentSurfaces = deriveSurfaces(enclosure, outline, lid);
      if (enclosureMode === 'hidden') return;
      for (const surf of mountableSurfaces(currentSurfaces)) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        let geo: THREE.BufferGeometry;
        if (surf.kind === 'top' && surf.polygon) {
          const shape = new THREE.Shape();
          surf.polygon.forEach((p, i) => {
            if (i === 0) shape.moveTo(p.x * MM, -p.z * MM);
            else shape.lineTo(p.x * MM, -p.z * MM);
          });
          shape.closePath();
          geo = new THREE.ShapeGeometry(shape);
          geo.rotateX(-Math.PI / 2);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.y = surf.origin.y * MM + 0.004;
          mesh.userData.baseY = mesh.position.y;
          mesh.renderOrder = 6;
          mesh.userData.surfaceId = surf.id;
          surfaceProxyLayer.add(mesh);
          surfaceProxies.push({ surf, mesh });
        } else {
          geo = new THREE.PlaneGeometry(
            (surf.uMax - surf.uMin) * MM,
            (surf.vMax - surf.vMin) * MM,
          );
          const mesh = new THREE.Mesh(geo, mat);
          const c = pointOnSurface(
            surf,
            (surf.uMin + surf.uMax) / 2,
            (surf.vMin + surf.vMax) / 2,
            1.2,
          );
          const basis = new THREE.Matrix4().makeBasis(
            new THREE.Vector3(surf.uAxis.x, surf.uAxis.y, surf.uAxis.z),
            new THREE.Vector3(surf.vAxis.x, surf.vAxis.y, surf.vAxis.z),
            new THREE.Vector3(surf.normal.x, surf.normal.y, surf.normal.z),
          );
          mesh.quaternion.setFromRotationMatrix(basis);
          mesh.position.set(c.x * MM, c.y * MM, c.z * MM);
          mesh.userData.baseY = mesh.position.y;
          mesh.renderOrder = 6;
          mesh.userData.surfaceId = surf.id;
          surfaceProxyLayer.add(mesh);
          surfaceProxies.push({ surf, mesh });
        }
      }
      updateLayerOffsets();
    }

    function setProxyHighlight(surfaceId: string | null, opacity: number) {
      for (const { surf, mesh } of surfaceProxies) {
        (mesh.material as THREE.MeshBasicMaterial).opacity =
          surf.id === surfaceId ? opacity : 0;
      }
    }


    // 3D 箱体拖拽手柄层：顶点球 / 边条 / 高度锥 + 轮廓环线。
    // 只在 enclosure 模式显示，不进导出/分享/演示（App 以 outlineEditActive 控制）。
    function effectiveOutlineNow(): OutlinePoint[] {
      const p = propsRef.current;
      return previewOutline ?? p.outline ?? rectOutline(p.enclosure);
    }
    function rebuildOutlineHandles() {
      disposeGroup(outlineLayer);
      outlineHandles = [];
      const p = propsRef.current;
      const active = !!p.outlineEditActive && p.enclosureMode !== 'hidden';
      outlineLayer.visible = active && currentExplode < 0.08;
      if (!active) {
        container?.removeAttribute('data-outline-handles');
        return;
      }
      const outline = effectiveOutlineNow();
      const wallMm = Math.max(2, p.enclosure.wallT);
      const topY = (wallMm + p.enclosure.innerH) * MM;
      const sel = p.outlineSelection ?? null;
      const isSel = (kind: string, index: number) =>
        !!sel && sel.kind === kind && (kind === 'height' || (sel as { index: number }).index === index);
      const matFor = (kind: string, index: number, base: THREE.Material) => {
        if (previewInvalid) return sharedMats.outlineInvalidMat;
        if (isSel(kind, index)) return sharedMats.outlineActiveMat;
        return base;
      };

      // 轮廓环线（自交/非法时变红）
      const loopPts = outline.map(
        (pt) => new THREE.Vector3(pt.x * MM, topY + 0.035, pt.z * MM),
      );
      if (loopPts.length > 1) loopPts.push(loopPts[0].clone());
      const loop = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(loopPts),
        new THREE.LineBasicMaterial({
          color: previewInvalid ? 0xdc2626 : 0x2563eb,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        }),
      );
      loop.renderOrder = 20;
      outlineLayer.add(loop);

      // 顶点球手柄
      outline.forEach((pt, i) => {
        const key = `vertex:${i}`;
        const r = isSel('vertex', i) || hoveredOutlineKey === key ? 0.075 : 0.058;
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(r, 24, 18),
          matFor('vertex', i, sharedMats.outlineVertexMat),
        );
        m.position.set(pt.x * MM, topY + 0.1, pt.z * MM);
        m.renderOrder = 21;
        m.userData.outlineSel = { kind: 'vertex', index: i } satisfies OutlineSelection;
        outlineLayer.add(m);
        outlineHandles.push({
          key,
          sel: { kind: 'vertex', index: i },
          mesh: m,
          pick: m,
          baseMat: sharedMats.outlineVertexMat,
          world: m.position.clone(),
        });
      });

      // 边条形手柄（侧壁中点外侧，沿边方向）
      outline.forEach((pt, i) => {
        const q = outline[(i + 1) % outline.length];
        const key = `edge:${i}`;
        const lenMm = edgeLength(outline, i);
        const n = edgeOutwardNormal(outline, i);
        const pillLen = Math.min(0.9, Math.max(0.3, lenMm * MM * 0.75));
        const r = isSel('edge', i) || hoveredOutlineKey === key ? 0.085 : 0.065;
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(r, r, pillLen, 18),
          matFor('edge', i, sharedMats.outlineEdgeMat),
        );
        const dir = new THREE.Vector3(q.x - pt.x, 0, q.z - pt.z).normalize();
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        m.position.set(
          ((pt.x + q.x) / 2 + n.x * 22) * MM,
          (wallMm + p.enclosure.innerH * 0.55) * MM,
          ((pt.z + q.z) / 2 + n.z * 22) * MM,
        );
        m.renderOrder = 21;
        m.userData.outlineSel = { kind: 'edge', index: i } satisfies OutlineSelection;
        outlineLayer.add(m);
        // 隐形大命中代理：橙条本身细，双击/拖拽都要好点中
        const pick = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.22, Math.max(pillLen + 0.2, lenMm * MM * 0.95), 10),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
        );
        pick.quaternion.copy(m.quaternion);
        pick.position.copy(m.position);
        pick.userData.outlineSel = m.userData.outlineSel;
        outlineLayer.add(pick);
        if (isSel('edge', i) || hoveredOutlineKey === key) {
          const bar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.045, 0.045, lenMm * MM, 12),
            sharedMats.outlineActiveMat,
          );
          bar.quaternion.copy(m.quaternion);
          bar.position.set(((pt.x + q.x) / 2) * MM, topY + 0.1, ((pt.z + q.z) / 2) * MM);
          bar.renderOrder = 22;
          outlineLayer.add(bar);
        }
        outlineHandles.push({
          key,
          sel: { kind: 'edge', index: i },
          mesh: m,
          pick,
          baseMat: sharedMats.outlineEdgeMat,
          world: m.position.clone(),
        });
      });

      // 高度手柄（包围盒右前角上方，锥+球）
      const xs = outline.map((pt) => pt.x);
      const zs = outline.map((pt) => pt.z);
      const hx = (Math.max(...xs) + 55) * MM;
      const hz = (Math.max(...zs) + 55) * MM;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.075, 0.17, 24),
        matFor('height', 0, sharedMats.outlineHeightMat),
      );
      cone.position.set(hx, topY + 0.2, hz);
      cone.renderOrder = 21;
      cone.userData.outlineSel = { kind: 'height' } satisfies OutlineSelection;
      outlineLayer.add(cone);
      outlineHandles.push({
        key: 'height',
        sel: { kind: 'height' },
        mesh: cone,
        pick: cone,
        baseMat: sharedMats.outlineHeightMat,
        world: cone.position.clone(),
      });

      // ---- 二期手柄：禁布区 / 阶梯分割线 / 凸盖区域 / 盖高 ----
      const selKeyOf = (sel2: OutlineSelection): string => {
        if (!sel2) return '';
        if (sel2.kind === 'keepout') return `keepout:${sel2.id}:${sel2.handle}:${sel2.corner ?? ''}`;
        if (sel2.kind === 'dome') return `dome:${sel2.handle}:${sel2.edge ?? ''}`;
        if (sel2.kind === 'vertex' || sel2.kind === 'edge') return `${sel2.kind}:${sel2.index}`;
        return sel2.kind;
      };
      const curSelKey = selKeyOf(sel);
      const addHandle = (
        key: string,
        sel2: Exclude<OutlineSelection, null>,
        meshObj: THREE.Mesh,
        baseMat: THREE.Material,
        pick?: THREE.Mesh,
      ) => {
        meshObj.renderOrder = 21;
        meshObj.userData.outlineSel = sel2;
        if (curSelKey === key || hoveredOutlineKey === key) {
          meshObj.material = sharedMats.outlineActiveMat;
        }
        outlineLayer.add(meshObj);
        const pickMesh = pick ?? meshObj;
        pickMesh.userData.outlineSel = sel2;
        if (pick) outlineLayer.add(pick);
        outlineHandles.push({
          key, sel: sel2, mesh: meshObj, pick: pickMesh, baseMat,
          world: meshObj.position.clone(),
        });
      };
      const frameLine = (pts: Array<[number, number]>, y: number, color: number) => {
        const v = pts.map(([x, z]) => new THREE.Vector3(x * MM, y, z * MM));
        if (v.length > 1) v.push(v[0].clone());
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(v),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }),
        );
        line.renderOrder = 20;
        outlineLayer.add(line);
      };

      // 禁布区：顶面边框 + 中心拖动手柄 + 角/边改尺寸手柄
      for (const ko of p.keepOuts ?? []) {
        const y = topY + 0.06;
        if (ko.shape === 'circle') {
          const pts: Array<[number, number]> = [];
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 2;
            pts.push([ko.x + Math.cos(a) * ko.w / 2, ko.z + Math.sin(a) * ko.w / 2]);
          }
          frameLine(pts, y, 0xdc2626);
        } else {
          frameLine([
            [ko.x - ko.w / 2, ko.z - ko.d / 2], [ko.x + ko.w / 2, ko.z - ko.d / 2],
            [ko.x + ko.w / 2, ko.z + ko.d / 2], [ko.x - ko.w / 2, ko.z + ko.d / 2],
          ], y, 0xdc2626);
        }
        const center = new THREE.Mesh(
          new THREE.BoxGeometry(0.13, 0.07, 0.13),
          sharedMats.keepOutHandleMat,
        );
        center.position.set(ko.x * MM, y + 0.04, ko.z * MM);
        addHandle(`keepout:${ko.id}:move:`, { kind: 'keepout', id: ko.id, handle: 'move' },
          center, sharedMats.keepOutHandleMat);
        const corners: Array<[number, number]> = ko.shape === 'circle'
          ? [[ko.x + ko.w / 2, ko.z]]
          : [
              [ko.x - ko.w / 2, ko.z - ko.d / 2], [ko.x + ko.w / 2, ko.z - ko.d / 2],
              [ko.x + ko.w / 2, ko.z + ko.d / 2], [ko.x - ko.w / 2, ko.z + ko.d / 2],
            ];
        corners.forEach(([cx, cz], ci) => {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 14), sharedMats.keepOutHandleMat);
          m.position.set(cx * MM, y + 0.04, cz * MM);
          addHandle(`keepout:${ko.id}:corner:${ci}`,
            { kind: 'keepout', id: ko.id, handle: 'corner', corner: ci },
            m, sharedMats.keepOutHandleMat);
        });
      }

      // 盖型手柄
      const lidCfg = normalizeLid(p.lid);
      const bbX = [Math.min(...xs), Math.max(...xs)];
      const bbZ = [Math.min(...zs), Math.max(...zs)];
      if (lidCfg.type === 'stepped') {
        const axis = lidCfg.stepAxis ?? 'x';
        const split = lidCfg.stepSplitMm ?? 0;
        const stepH = lidCfg.stepHeightMm ?? 0;
        const span = stepRiserSpan(outline, axis, split) ??
          (axis === 'x' ? { min: bbZ[0], max: bbZ[1] } : { min: bbX[0], max: bbX[1] });
        const mid = (span.min + span.max) / 2;
        const barLen = Math.max(0.2, (span.max - span.min) * MM * 0.8);
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, barLen, 18), sharedMats.lidHandleMat);
        const dirV = axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
        bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirV);
        bar.position.set(
          (axis === 'x' ? split : mid) * MM,
          topY + Math.max(0, stepH) * MM + 0.14,
          (axis === 'x' ? mid : split) * MM,
        );
        const pick = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.13, barLen + 0.16, 10),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
        );
        pick.quaternion.copy(bar.quaternion);
        pick.position.copy(bar.position);
        addHandle('stepSplit', { kind: 'stepSplit' }, bar, sharedMats.lidHandleMat, pick);
        // 阶梯高面高度锥
        const hiCoord = axis === 'x'
          ? (split + bbX[1]) / 2 : (split + bbZ[1]) / 2;
        const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 24), sharedMats.lidHandleMat);
        cone2.position.set(
          (axis === 'x' ? hiCoord : mid) * MM,
          topY + stepH * MM + 0.22,
          (axis === 'x' ? mid : hiCoord) * MM,
        );
        addHandle('stepHeight', { kind: 'stepHeight' }, cone2, sharedMats.lidHandleMat);
      } else if (lidCfg.type === 'dome') {
        const rect = domeRect(lidCfg)!;
        const y = topY + rect.heightMm * MM + 0.06;
        frameLine([
          [rect.xMin, rect.zMin], [rect.xMax, rect.zMin],
          [rect.xMax, rect.zMax], [rect.xMin, rect.zMax],
        ], y, 0x7c3aed);
        const cx = (rect.xMin + rect.xMax) / 2;
        const cz = (rect.zMin + rect.zMax) / 2;
        const center = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.13), sharedMats.lidHandleMat);
        center.position.set(cx * MM, y + 0.04, cz * MM);
        addHandle('dome:move:', { kind: 'dome', handle: 'move' }, center, sharedMats.lidHandleMat);
        const edgePts: Array<['x+' | 'x-' | 'z+' | 'z-', number, number]> = [
          ['x+', rect.xMax, cz], ['x-', rect.xMin, cz],
          ['z+', cx, rect.zMax], ['z-', cx, rect.zMin],
        ];
        for (const [edge, ex, ez] of edgePts) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 14), sharedMats.lidHandleMat);
          m.position.set(ex * MM, y + 0.04, ez * MM);
          addHandle(`dome:edge:${edge}`, { kind: 'dome', handle: 'edge', edge }, m, sharedMats.lidHandleMat);
        }
        const cone3 = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 24), sharedMats.lidHandleMat);
        cone3.position.set((rect.xMax + 45) * MM, y + 0.14, (rect.zMax + 45) * MM);
        addHandle('domeHeight', { kind: 'domeHeight' }, cone3, sharedMats.lidHandleMat);
      }

      // 重建后立即更新矩阵：紧接着的指针射线（双击第二下）不等下一帧渲染
      outlineLayer.updateMatrixWorld(true);
      requestRender();
    }
    rebuildOutlineHandlesRef.current = rebuildOutlineHandles;

    // Helper: build all surface-mounted enclosure components with live LCD
    function rebuildComponents() {
      disposeGroup(componentsSideLayer);
      disposeGroup(componentsTopLayer);
      componentPickTargets = [];

      const { components, enclosure, outline, enclosureMode, componentValidations, selectedComponentId, stats } =
        propsRef.current;
      const visible = enclosureMode !== 'hidden';
      componentsSideLayer.visible = visible;
      componentsTopLayer.visible = visible;
      rebuildSurfaceProxies();
      if (!visible || components.length === 0) return;

      if (screenTexCache) screenTexCache.dispose();
      screenTexCache = createSocScreenTexture(stats);
      screenTexCache.anisotropy = maxAniso;

      for (const comp of components) {
        const val = componentValidations[comp.id];
        const status = val ? val.status : 'ok';
        const isSelected = comp.id === selectedComponentId;
        const g = buildEnclosureComponentGroup(comp, screenTexCache, status, isSelected, stats, propsRef.current.labelInfo);
        const { pos, quat, surface } = getComponentWorldTransform(
          comp,
          enclosure,
          outline,
          0,
          currentSurfaces,
        );
        g.position.copy(pos);
        g.quaternion.copy(quat);

        g.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && m.userData.componentId) {
            componentPickTargets.push(m);
          }
        });

        if (surface.kind === 'top') componentsTopLayer.add(g);
        else componentsSideLayer.add(g);
      }
      requestRender();
    }
    rebuildComponentsRef.current = rebuildComponents;

    // Helper: crisp external CAD dimension extension lines & clean projected label anchors
    function rebuildDimLines() {
      disposeGroup(dimLinesLayer);
      labelAnchors = [];

      const { enclosure, cells, spec, visibility } = propsRef.current;
      const inW = enclosure.innerW * MM;
      const inD = enclosure.innerD * MM;
      const inH = enclosure.innerH * MM;
      const wall = Math.max(2, enclosure.wallT) * MM;
      const outW = inW + wall * 2;
      const outD = inD + wall * 2;
      const offset = 0.42;

      const lineMat = new THREE.LineBasicMaterial({
        color: 0x4b5c70,
        transparent: true,
        opacity: 0.55,
      });

      const addDimLine = (p1: THREE.Vector3, p2: THREE.Vector3, ext1: THREE.Vector3, ext2: THREE.Vector3) => {
        const pts = [ext1, p1, p1, p2, p2, ext2];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        dimLinesLayer.add(new THREE.LineSegments(geo, lineMat));
      };

      // Width (X) line cleanly in front of box
      const wz = outD / 2 + offset;
      addDimLine(
        new THREE.Vector3(-inW / 2, 0.02, wz),
        new THREE.Vector3(inW / 2, 0.02, wz),
        new THREE.Vector3(-inW / 2, 0.02, outD / 2 + 0.08),
        new THREE.Vector3(inW / 2, 0.02, outD / 2 + 0.08),
      );
      labelAnchors.push({
        id: 'dim_w',
        text: `内宽 ${Math.round(enclosure.innerW)}`,
        pos: new THREE.Vector3(0, 0.08, wz + 0.08),
        tone: 'neutral',
      });

      // Depth (Z) line cleanly to the right of box
      const dx = outW / 2 + offset;
      addDimLine(
        new THREE.Vector3(dx, 0.02, -inD / 2),
        new THREE.Vector3(dx, 0.02, inD / 2),
        new THREE.Vector3(outW / 2 + 0.08, 0.02, -inD / 2),
        new THREE.Vector3(outW / 2 + 0.08, 0.02, inD / 2),
      );
      labelAnchors.push({
        id: 'dim_d',
        text: `内深 ${Math.round(enclosure.innerD)}`,
        pos: new THREE.Vector3(dx + 0.14, 0.08, 0),
        tone: 'neutral',
      });

      // Height (Y) line cleanly at rear-right corner
      const hx = outW / 2 + offset;
      const hz = -outD / 2 - 0.14;
      addDimLine(
        new THREE.Vector3(hx, 0.02, hz),
        new THREE.Vector3(hx, wall + inH, hz),
        new THREE.Vector3(outW / 2 + 0.08, 0.02, hz),
        new THREE.Vector3(outW / 2 + 0.08, wall + inH, hz),
      );
      labelAnchors.push({
        id: 'dim_h',
        text: `内高 ${Math.round(enclosure.innerH)}`,
        pos: new THREE.Vector3(hx + 0.16, (wall + inH) * 0.55, hz),
        tone: 'neutral',
      });

      // Clean B+ / B- terminal labels only when labels toggled on
      if (visibility.labels && cells.length > 0) {
        const segs = computeBusbarSegments(cells, spec);
        const topY = (wall + 4 + spec.heightMm) * MM + 0.28 + currentExplode * 0.56;
        for (const s of segs) {
          if (s.kind === 'terminal_neg' && s.points[1]) {
            labelAnchors.push({
              id: 'b_neg',
              text: '总负 B−',
              pos: new THREE.Vector3(s.points[1].x * MM, topY, s.points[1].z * MM),
              tone: 'negative',
              always: true,
            });
          } else if (s.kind === 'terminal_pos' && s.points[1]) {
            labelAnchors.push({
              id: 'b_pos',
              text: '总正 B+',
              pos: new THREE.Vector3(s.points[1].x * MM, topY, s.points[1].z * MM),
              tone: 'positive',
              always: true,
            });
          }
        }
      }

      dimLinesLayer.visible = visibility.dimensions || activeDrag?.kind === 'resize';
      requestRender();
    }
    rebuildDimLinesRef.current = rebuildDimLines;

    function updateSelectionRings() {
      const { selectedCellId, clearance } = propsRef.current;
      if (instancedCells) {
        const flagged = new Map<string, string>();
        for (const id of clearance.collidingCellIds) flagged.set(id, '#dc2626');
        for (const id of clearance.outOfBoundsCellIds) flagged.set(id, '#dc2626');
        if (hoveredCellId && !flagged.has(hoveredCellId)) flagged.set(hoveredCellId, '#0ea5e9');
        const sel = selectedCellId ?? propsRef.current.wiringSourceId;
        if (sel && !flagged.has(sel)) flagged.set(sel, '#2563eb');
        for (const id of propsRef.current.highlightCellIds ?? []) {
          if (!flagged.has(id)) flagged.set(id, '#2563eb');
        }
        instancedCells.updateRings(flagged);
        requestRender();
        return;
      }
      cellRingById.forEach((ring, id) => {
        const isCollision =
          clearance.collidingCellIds.has(id) || clearance.outOfBoundsCellIds.has(id);
        const isSelected = id === selectedCellId;
        const isHovered = id === hoveredCellId;
        ring.visible = isCollision || isSelected || isHovered;
        ring.material = isCollision
          ? sharedMats.collisionMat
          : isSelected
            ? sharedMats.selectionMat
            : sharedMats.hoverMat;
      });
      requestRender();
    }

    updateRingsRef.current = updateSelectionRings;

    function updateCursor() {
      const mode = propsRef.current.interactionMode;
      if (activeDrag) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      if (hoveredAxis) {
        renderer.domElement.style.cursor = hoveredAxis === 'y' ? 'ns-resize' : 'ew-resize';
        return;
      }
      if (mode === 'enclosure' && hoveredOutlineKey) {
        renderer.domElement.style.cursor = hoveredOutlineKey === 'height' ? 'ns-resize' : 'grab';
        return;
      }
      if (hoveredCellId) {
        if (mode === 'copy' || mode === 'batchCopy') renderer.domElement.style.cursor = 'copy';
        else if (mode === 'move') renderer.domElement.style.cursor = 'grab';
        else if (mode === 'polarity') renderer.domElement.style.cursor = 'pointer';
        else renderer.domElement.style.cursor = 'pointer';
        return;
      }
      renderer.domElement.style.cursor = mode === 'orbit' ? 'grab' : 'default';
    }
    updateCursorRef.current = updateCursor;

    function applyCameraPreset(preset: CameraViewPreset['id']) {
      const { enclosure } = propsRef.current;
      const outW = (enclosure.innerW + enclosure.wallT * 2) * MM;
      const outD = (enclosure.innerD + enclosure.wallT * 2) * MM;
      const outH = (enclosure.innerH + enclosure.wallT * 2) * MM;
      const maxSpan = Math.max(outW, outD, outH * 1.4, 2.2);
      const dist = maxSpan * 1.65;
      const targetY = outH * 0.44;

      cameraAnim.targetLook.set(0, targetY, 0);
      if (preset === 'top') {
        cameraAnim.targetPos.set(0, dist * 1.35, 0.01);
      } else if (preset === 'bottom') {
        cameraAnim.targetPos.set(0, -dist * 1.25, 0.08);
      } else if (preset === 'front') {
        cameraAnim.targetPos.set(0, targetY + 0.1, dist * 1.15);
      } else if (preset === 'right') {
        cameraAnim.targetPos.set(dist * 1.15, targetY + 0.15, 0);
      } else if (preset === 'left') {
        cameraAnim.targetPos.set(-dist * 1.15, targetY + 0.15, 0);
      } else {
        // iso / fit
        cameraAnim.targetPos.set(dist * 0.72, targetY + dist * 0.62, dist * 0.88);
      }
      cameraAnim.active = true;
      requestRender();
    }
    applyCameraPresetRef.current = applyCameraPreset;

    // 演示手动视角缩放按钮：沿视线推拉（脚本相机接管时 App 侧改 demoZoomScale）
    applyDemoZoomRef.current = (factor: number) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      cameraAnim.active = false;
      _vec3.copy(camera.position).sub(controls.target);
      const len = _vec3.length();
      if (len < 1e-6) return;
      const next = Math.max(controls.minDistance, Math.min(controls.maxDistance, len / factor));
      camera.position.copy(controls.target).addScaledVector(_vec3.normalize(), next);
      requestRender();
    };

    function updatePointerNDC(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function updateGhost(xMm: number, zMm: number, valid: boolean, showLinkFrom?: { x: number; z: number }) {
      const { spec, enclosure } = propsRef.current;
      const r = (spec.diameterMm / 2) * MM;
      const h = spec.heightMm * MM;
      const baseFloorY = (enclosure.wallT + 4) * MM + 0.018;

      ghostCyl.geometry.dispose();
      ghostCyl.geometry = new THREE.CylinderGeometry(r, r, h, 24);
      ghostCyl.position.set(0, h / 2, 0);
      ghostCyl.material = valid ? sharedMats.ghostValidMat : sharedMats.ghostInvalidMat;

      ghostRing.geometry.dispose();
      ghostRing.geometry = new THREE.RingGeometry(r * 1.06, r * 1.28, 32);
      ghostRing.position.set(0, h + 0.032, 0);
      ghostRing.material = valid ? sharedMats.selectionMat : sharedMats.collisionMat;

      ghostGroup.position.set(xMm * MM, baseFloorY, zMm * MM);
      ghostGroup.visible = true;

      if (showLinkFrom) {
        const y = baseFloorY + h + 0.05;
        const pos = guideLine.geometry.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, showLinkFrom.x * MM, y, showLinkFrom.z * MM);
        pos.setXYZ(1, xMm * MM, y, zMm * MM);
        pos.needsUpdate = true;
        guideLine.computeLineDistances();
        guideLine.visible = true;
      } else {
        guideLine.visible = false;
      }
    }

    function clearBatchGhosts() {
      while (batchGhostGroup.children.length > 0) {
        const child = batchGhostGroup.children.pop() as THREE.Mesh;
        if (child.geometry) child.geometry.dispose();
      }
      batchGhostGroup.visible = false;
    }

    function updateBatchGhosts(candidates: CellInstance[], valid: boolean, layerIndex: number) {
      clearBatchGhosts();
      if (candidates.length === 0) return;
      const { spec, enclosure } = propsRef.current;
      const r = (spec.diameterMm / 2) * MM;
      const h = spec.heightMm * MM;
      const baseFloorY = (enclosure.wallT + 4) * MM + 0.018 + layerIndex * getLayerStepMm(spec) * MM;
      const mat = valid ? sharedMats.ghostValidMat : sharedMats.ghostInvalidMat;
      const isCyl = spec.form === 'cylindrical';
      const w = (spec.widthMm ?? spec.diameterMm) * MM;
      const d = (spec.depthMm ?? spec.diameterMm) * MM;

      const geo = isCyl
        ? new THREE.CylinderGeometry(r, r, h, 20)
        : new THREE.BoxGeometry(w, h, d);

      // Limit visual mesh count for huge drags while keeping all candidates in commit
      const visibleList = candidates.slice(0, 120);
      for (let i = 0; i < visibleList.length; i++) {
        const c = visibleList[i];
        const m = new THREE.Mesh(geo.clone(), mat);
        m.position.set(c.x * MM, baseFloorY + h / 2, c.z * MM);
        batchGhostGroup.add(m);
      }
      geo.dispose();
      batchGhostGroup.visible = true;
    }

    // Pointer Events for Cell Drag / Drag-Copy / Flip Polarity / Box Resize Handles
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      updatePointerNDC(e);
      _raycaster.setFromCamera(_pointer, camera);

      const p = propsRef.current;

      // 0. 3D 箱体拖拽手柄（enclosure 模式优先，模式互斥）
      if (p.interactionMode === 'enclosure' && p.outlineEditActive && outlineHandles.length > 0) {
        const hits = _raycaster.intersectObjects(
          outlineHandles.map((h) => h.pick),
          false,
        );
        if (hits.length > 0) {
          const sel = hits[0].object.userData.outlineSel as Exclude<OutlineSelection, null>;
          container!.dataset.outlineLastHit = `${sel.kind}:${sel.kind === 'vertex' || sel.kind === 'edge' ? sel.index : ''}@${Math.round(performance.now())}`;
          // 双击边条加顶点（手动检测，指针捕获下 dblclick 不可靠）
          if (sel.kind === 'edge') {
            const now = performance.now();
            const last = lastEdgeClick;
            if (
              last &&
              last.index === sel.index &&
              now - last.time < 900 &&
              Math.hypot(e.clientX - last.x, e.clientY - last.y) < 8
            ) {
              lastEdgeClick = null;
              p.onInsertOutlineVertex?.(sel.index);
              return;
            }
            lastEdgeClick = { index: sel.index, time: now, x: e.clientX, y: e.clientY };
          }

          // 二期：禁布区 / 盖型手柄拖拽
          if (sel.kind !== 'vertex' && sel.kind !== 'edge' && sel.kind !== 'height') {
            const wallMm2 = Math.max(2, p.enclosure.wallT);
            _dragPlane.set(new THREE.Vector3(0, 1, 0), -((wallMm2 + p.enclosure.innerH) * MM + 0.1));
            let grabDx = 0;
            let grabDz = 0;
            if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
              const hitX = _hitPoint.x / MM;
              const hitZ = _hitPoint.z / MM;
              if (sel.kind === 'keepout' && sel.handle === 'move') {
                const zone = (p.keepOuts ?? []).find((k) => k.id === sel.id);
                if (zone) { grabDx = zone.x - hitX; grabDz = zone.z - hitZ; }
              } else if (sel.kind === 'dome' && sel.handle === 'move') {
                const lid0 = normalizeLid(p.lid);
                grabDx = (lid0.domeCenterXMm ?? 0) - hitX;
                grabDz = (lid0.domeCenterZMm ?? 0) - hitZ;
              }
            }
            activeDrag = {
              kind: 'part_drag',
              sel,
              startKeepOuts: (p.keepOuts ?? []).map((k) => ({ ...k })),
              startLid: normalizeLid(p.lid),
              grabDx,
              grabDz,
              startPointerY: e.clientY,
              currentPartial: {},
              pointerId: e.pointerId,
            };
            p.onOutlineSelect?.(sel);
            p.onSelectCell(null);
            p.onSelectComponent(null);
            p.onEnclosurePartDrag?.({}, 'start');
            controls.enabled = false;
            renderer.domElement.setPointerCapture(e.pointerId);
            updateCursor();
            p.onDragFeedback(
              `${trRef.current('拖动：', 'Dragging: ')}${fmtOutlineSelectionLabel(p.outline ?? rectOutline(p.enclosure), sel, p.enclosure.innerH, { keepOuts: p.keepOuts, lid: p.lid }, isEnRef.current)}`,
              'ok',
            );
            requestRender();
            return;
          }
          const startOutline = (p.outline ?? rectOutline(p.enclosure)).map((pt) => ({ ...pt }));
          const wallMm = Math.max(2, p.enclosure.wallT);
          const planeY =
            sel.kind === 'edge'
              ? (wallMm + p.enclosure.innerH * 0.55) * MM
              : (wallMm + p.enclosure.innerH) * MM + 0.1;
          _dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
          let grabDx = 0;
          let grabDz = 0;
          let startHitX = hits[0].point.x / MM;
          let startHitZ = hits[0].point.z / MM;
          if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
            startHitX = _hitPoint.x / MM;
            startHitZ = _hitPoint.z / MM;
            if (sel.kind === 'vertex') {
              grabDx = startOutline[sel.index].x - startHitX;
              grabDz = startOutline[sel.index].z - startHitZ;
            }
          }
          activeDrag = {
            kind: 'outline_drag',
            sel,
            startOutline,
            startEnclosure: { ...p.enclosure },
            grabDx,
            grabDz,
            startHitX,
            startHitZ,
            startPointerY: e.clientY,
            currentOutline: startOutline,
            currentEnclosure: { ...p.enclosure },
            valid: true,
            pointerId: e.pointerId,
          };
          p.onOutlineSelect?.(sel);
          p.onSelectCell(null);
          p.onSelectComponent(null);
          p.onOutlineDrag?.(startOutline, { ...p.enclosure }, 'start', true);
          controls.enabled = false;
          renderer.domElement.setPointerCapture(e.pointerId);
          updateCursor();
          p.onDragFeedback(
            sel.kind === 'height'
              ? trRef.current(
                  `拖动改箱高：内高 ${Math.round(p.enclosure.innerH)} mm`,
                  `Drag height: inner H ${Math.round(p.enclosure.innerH)} mm`,
                )
              : `${trRef.current(
                  `拖动${sel.kind === 'vertex' ? '顶点' : '侧壁'}：`,
                  `Drag ${sel.kind === 'vertex' ? 'vertex' : 'wall'}: `,
                )}${fmtOutlineSelectionLabel(startOutline, sel, p.enclosure.innerH, undefined, isEnRef.current)}`,
            'ok',
          );
          requestRender();
          return;
        }
        // 点空白清选中（仍可旋转视角）
        p.onOutlineSelect?.(null);
      }

      // 1. Check 3D enclosure resize handles first
      if (handlesLayer.visible && resizeHandles.length > 0) {
        const handleMeshes = resizeHandles.map((h) => h.mesh);
        const hHits = _raycaster.intersectObjects(handleMeshes, false);
        if (hHits.length > 0) {
          const axis = hHits[0].object.userData.resizeAxis as 'x' | 'z' | 'y';
          const hit = hHits[0].point;
          _dragPlane.set(new THREE.Vector3(0, 1, 0), -hit.y);
          activeDrag = {
            kind: 'resize',
            axis,
            startDims: { ...p.enclosure },
            startPoint: hit.clone(),
            startPointerY: e.clientY,
            currentDims: { ...p.enclosure },
            pointerId: e.pointerId,
          };
          controls.enabled = false;
          renderer.domElement.setPointerCapture(e.pointerId);
          updateCursor();
          p.onDragFeedback(
            axis === 'x'
              ? trRef.current(
                  `拖动调整箱体内宽: ${Math.round(p.enclosure.innerW)} mm`,
                  `Drag to resize inner width: ${Math.round(p.enclosure.innerW)} mm`,
                )
              : axis === 'z'
                ? trRef.current(
                    `拖动调整箱体内深: ${Math.round(p.enclosure.innerD)} mm`,
                    `Drag to resize inner depth: ${Math.round(p.enclosure.innerD)} mm`,
                  )
                : trRef.current(
                    `拖动调整箱体内高: ${Math.round(p.enclosure.innerH)} mm`,
                    `Drag to resize inner height: ${Math.round(p.enclosure.innerH)} mm`,
                  ),
            'ok',
          );
          return;
        }
      }

      // 1b. Check mounted enclosure components (clickable in 'component' or 'orbit' mode!)
      if (
        (p.interactionMode === 'component' || p.interactionMode === 'orbit') &&
        componentPickTargets.length > 0 &&
        p.enclosureMode !== 'hidden'
      ) {
        const compHits = _raycaster.intersectObjects(componentPickTargets, false);
        if (compHits.length > 0) {
          const compId = compHits[0].object.userData.componentId as string;
          const comp = p.components.find((c) => c.id === compId);
          if (comp) {
            p.onSelectComponent(compId);
            p.onSelectCell(null);

            if (p.interactionMode === 'component') {
              const surf = resolveComponentSurface(comp, currentSurfaces);
              const hitPt = compHits[0].point.clone();
              hitPt.y -= surf.kind === 'top' ? currentExplode * 1.28 : -currentExplode * 0.45;
              const grabUv = worldToSurfaceUV(surf, hitPt);
              activeDrag = {
                kind: 'component_drag',
                compId: comp.id,
                comp,
                currentSurfaceId: surf.id,
                currentU: comp.u,
                currentV: comp.v,
                grabOffsetU: comp.u - grabUv.u,
                grabOffsetV: comp.v - grabUv.v,
                pointerId: e.pointerId,
              };
              controls.enabled = false;
              renderer.domElement.setPointerCapture(e.pointerId);
              setProxyHighlight(surf.id, 0.16);
              updateCursor();
              p.onDragFeedback(
                trRef.current(
                  `拖动组件：${fmtSurface(surf)}（可拖到任意面）`,
                  `Dragging component: ${fmtSurface(surf)} (drop on any face)`,
                ),
                'ok',
              );
              requestRender();
            }
            return;
          }
        }
      }

      // 2. Check cell hit（大阵列走快速拾取，避免逐实例三角形求交）
      const fastCellId = instancedCells ? pickCellIdFast() : null;
      const cHits = instancedCells ? [] : _raycaster.intersectObjects(cellPickTargets, false);
      if (fastCellId || cHits.length > 0) {
        const cellId = fastCellId ?? cellIdFromHit(cHits[0]);
        if (!cellId) return;
        const cell = p.cells.find((c) => c.id === cellId);
        if (!cell) return;

        p.onSelectComponent(null);
        p.onSelectCell(cellId);

        if (p.interactionMode === 'polarity') {
          p.onFlipCell(cellId);
          return;
        }

        if (p.interactionMode === 'wiring') {
          p.onWireCellClick?.(cellId);
          return;
        }

        const wantBatchCopy =
          p.interactionMode === 'batchCopy' || (p.interactionMode === 'copy' && e.shiftKey);
        const wantCopy = !wantBatchCopy && (p.interactionMode === 'copy' || (p.interactionMode === 'move' && e.altKey));
        const wantMove = p.interactionMode === 'move' && !e.altKey;

        if (wantBatchCopy) {
          const baseFloorY = (p.enclosure.wallT + 4) * MM + p.spec.heightMm * 0.5 * MM;
          _dragPlane.set(new THREE.Vector3(0, 1, 0), -baseFloorY);
          activeDrag = {
            kind: 'cell_batch_copy',
            sourceId: cellId,
            sourceX: cell.x,
            sourceZ: cell.z,
            layerIndex: cell.layerIndex ?? 0,
            candidates: [],
            label: '',
            valid: false,
            pointerId: e.pointerId,
          };
          controls.enabled = false;
          renderer.domElement.setPointerCapture(e.pointerId);
          updateCursor();
          p.onDragFeedback(
            trRef.current(
              '整体复制：横向拖出整列(+S) / 纵向拖出整行(+P)',
              'Batch copy: drag horizontally for columns (+S) / vertically for rows (+P)',
            ),
            'ok',
          );
          requestRender();
          return;
        }

        if (wantCopy || wantMove) {
          const baseFloorY = (p.enclosure.wallT + 4) * MM + p.spec.heightMm * 0.5 * MM;
          _dragPlane.set(new THREE.Vector3(0, 1, 0), -baseFloorY);
          activeDrag = {
            kind: wantCopy ? 'cell_copy' : 'cell_move',
            sourceId: cellId,
            sourceX: cell.x,
            sourceZ: cell.z,
            targetX: cell.x,
            targetZ: cell.z,
            valid: !wantCopy,
            pointerId: e.pointerId,
            startedAt: performance.now(),
          };
          controls.enabled = false;
          renderer.domElement.setPointerCapture(e.pointerId);
          updateGhost(cell.x, cell.z, !wantCopy, { x: cell.x, z: cell.z });
          updateCursor();
          p.onDragFeedback(
            wantCopy
              ? trRef.current(
                  '复制拖拽：拖至空位释放生成新电芯（按住 Shift 整体复制）',
                  'Copy drag: release on an empty slot to add a cell (hold Shift to batch copy)',
                )
              : trRef.current(
                  '移动拖拽：自动吸附阵列网格',
                  'Move drag: snaps automatically to array grid',
                ),
            'ok',
          );
          requestRender();
        }
        return;
      }

      // Clicked empty canvas -> deselect only if orbit click
      if (p.interactionMode === 'orbit') {
        p.onSelectCell(null);
        p.onSelectComponent(null);
      }
    };

    let lastHoverRaycast = 0;
    const onPointerMove = (e: PointerEvent) => {
      const p = propsRef.current;
      updatePointerNDC(e);
      _raycaster.setFromCamera(_pointer, camera);

      if (activeDrag) {
        if (activeDrag.kind === 'outline_drag') {
          const d = activeDrag;
          const snapOn = p.outlineSnap !== false;
          let candidate = d.currentOutline;
          let nextEnclosure = d.currentEnclosure;
          let readout = '';
          if (d.sel.kind === 'height') {
            const deltaPx = d.startPointerY - e.clientY;
            const rawH = d.startEnclosure.innerH + deltaPx * 0.65;
            const snappedH = snapOn ? Math.round(rawH / 5) * 5 : Math.round(rawH);
            const innerH = Math.max(p.spec.heightMm + 16, Math.min(420, snappedH));
            nextEnclosure = { ...d.startEnclosure, innerH };
            candidate = d.startOutline;
            readout = trRef.current(
              `箱体内高 H = ${innerH} mm`,
              `Inner height H = ${innerH} mm`,
            );
          } else if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
            const hitX = _hitPoint.x / MM;
            const hitZ = _hitPoint.z / MM;
            if (d.sel.kind === 'vertex') {
              candidate = moveVertex(
                d.startOutline,
                d.sel.index,
                { x: hitX + d.grabDx, z: hitZ + d.grabDz },
                snapOn,
                p.outlineLocks,
              );
              readout = fmtOutlineSelectionLabel(candidate, d.sel, p.enclosure.innerH, undefined, isEnRef.current);
            } else if (d.sel.kind === 'edge') {
              const n = edgeOutwardNormal(d.startOutline, d.sel.index);
              const delta = (hitX - d.startHitX) * n.x + (hitZ - d.startHitZ) * n.z;
              const res = translateEdge(d.startOutline, d.sel.index, delta, snapOn, p.outlineLocks);
              candidate = res.outline;
              readout = `${fmtOutlineSelectionLabel(candidate, d.sel, p.enclosure.innerH, undefined, isEnRef.current)} · ${trRef.current('偏移', 'Offset')} ${res.appliedDeltaMm >= 0 ? '+' : ''}${res.appliedDeltaMm} mm`;
            }
          } else {
            return;
          }
          const valid = isValidDragOutline(candidate);
          d.currentOutline = candidate;
          d.currentEnclosure = nextEnclosure;
          d.valid = valid;
          previewOutline = candidate;
          previewInvalid = !valid;
          rebuildOutlineHandles();
          if (valid) {
            const out = candidate;
            const enc = nextEnclosure;
            applyOutlineThrottled(() => propsRef.current.onOutlineDrag?.(out, enc, 'move', true));
            const outCount = p.clearance.outOfBoundsCellIds.size;
            p.onDragFeedback(
              outCount > 0
                ? trRef.current(
                    `${readout} · ${outCount} 支电芯越界（松手后可重新填充）`,
                    `${readout} · ${outCount} cell(s) out of bounds (refill after release)`,
                  )
                : readout,
              outCount > 0 ? 'warn' : 'ok',
            );
          } else {
            p.onDragFeedback(
              trRef.current(
                '轮廓自交或边太短，松手将回退',
                'Outline self-intersects or edge too short; will revert on release',
              ),
              'warn',
            );
          }
          requestRender();
          return;
        }


        if (activeDrag.kind === 'part_drag') {
          const d = activeDrag;
          const snapOn = p.outlineSnap !== false;
          const outlineNow = p.outline ?? rectOutline(p.enclosure);
          let partial: { keepOuts?: KeepOutZone[]; lid?: LidConfig } = {};
          let readout = '';
          const verticalKind = d.sel.kind === 'stepHeight' || d.sel.kind === 'domeHeight';
          if (verticalKind) {
            const deltaMm = (d.startPointerY - e.clientY) * 0.65;
            if (d.sel.kind === 'stepHeight') {
              const lid0 = normalizeLid(d.startLid);
              partial = { lid: dragStepHeight(d.startLid, (lid0.stepHeightMm ?? 0) + deltaMm, snapOn) };
            } else {
              const lid0 = normalizeLid(d.startLid);
              partial = { lid: dragDomeHeight(d.startLid, (lid0.domeHeightMm ?? 0) + deltaMm, snapOn) };
            }
          } else if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
            const hitX = _hitPoint.x / MM;
            const hitZ = _hitPoint.z / MM;
            if (d.sel.kind === 'keepout') {
              const zone = d.startKeepOuts.find((k) => k.id === (d.sel as { id: string }).id);
              if (zone) {
                const nextZone = d.sel.handle === 'move'
                  ? moveKeepOut(zone, { x: hitX + d.grabDx, z: hitZ + d.grabDz }, snapOn, outlineNow)
                  : resizeKeepOut(zone, d.sel.corner ?? 0, { x: hitX, z: hitZ }, snapOn, outlineNow);
                partial = { keepOuts: d.startKeepOuts.map((k) => (k.id === zone.id ? nextZone : k)) };
              }
            } else if (d.sel.kind === 'stepSplit') {
              const axis = normalizeLid(d.startLid).stepAxis ?? 'x';
              partial = { lid: dragStepSplit(d.startLid, axis === 'x' ? hitX : hitZ, snapOn, outlineNow) };
            } else if (d.sel.kind === 'dome') {
              partial = {
                lid: d.sel.handle === 'move'
                  ? dragDomeMove(d.startLid, { x: hitX + d.grabDx, z: hitZ + d.grabDz }, snapOn, outlineNow)
                  : dragDomeEdge(
                      d.startLid,
                      d.sel.edge ?? 'x+',
                      (d.sel.edge ?? 'x+').startsWith('x') ? hitX : hitZ,
                      snapOn,
                      outlineNow,
                    ),
              };
            }
          } else {
            return;
          }
          d.currentPartial = partial;
          readout = fmtOutlineSelectionLabel(outlineNow, d.sel, p.enclosure.innerH, {
            keepOuts: partial.keepOuts ?? p.keepOuts,
            lid: partial.lid ?? p.lid,
          }, isEnRef.current);
          applyOutlineThrottled(() => propsRef.current.onEnclosurePartDrag?.(partial, 'move'));
          const outCount = p.clearance.outOfBoundsCellIds.size;
          p.onDragFeedback(
            outCount > 0
              ? trRef.current(
                  `${readout} · ${outCount} 支电芯越界/压禁布区`,
                  `${readout} · ${outCount} cell(s) out of bounds or in keep-out`,
                )
              : readout,
            outCount > 0 ? 'warn' : 'ok',
          );
          requestRender();
          return;
        }

        if (activeDrag.kind === 'component_drag') {
          const proxyHits = _raycaster.intersectObjects(
            surfaceProxies.map((x) => x.mesh),
            false,
          );
          if (proxyHits.length > 0) {
            const surfId = proxyHits[0].object.userData.surfaceId as string;
            const entry = surfaceProxies.find((x) => x.surf.id === surfId);
            if (entry) {
              const surf = entry.surf;
              const hitPt = proxyHits[0].point.clone();
              hitPt.y -= surf.kind === 'top' ? currentExplode * 1.28 : -currentExplode * 0.45;
              const raw = worldToSurfaceUV(surf, hitPt);
              const sameSurface = surf.id === activeDrag.currentSurfaceId;
              const clamped = snapAndClampOnSurface(
                surf,
                raw.u + (sameSurface ? activeDrag.grabOffsetU : 0),
                raw.v + (sameSurface ? activeDrag.grabOffsetV : 0),
                activeDrag.comp,
                5,
              );
              activeDrag.currentSurfaceId = surf.id;
              activeDrag.currentU = clamped.u;
              activeDrag.currentV = clamped.v;
              setProxyHighlight(surf.id, 0.16);
              p.onMoveComponent(activeDrag.compId, surf.id, clamped.u, clamped.v, false);
              const vInfo = p.componentValidations[activeDrag.compId];
              if (vInfo?.internalConflict) {
                p.onDragFeedback(
                  trRef.current(
                    `警告：${fmtSurface(surf)} 内部深度不足，与电芯干涉 (可用 ${vInfo.availableDepthMm}mm)`,
                    `Warning: insufficient depth on ${fmtSurface(surf)}, interferes with cells (${vInfo.availableDepthMm}mm free)`,
                  ),
                  'warn',
                );
              } else if (vInfo?.overlapsIds.length) {
                p.onDragFeedback(
                  trRef.current(
                    `警告：与同面其他组件重叠`,
                    `Warning: overlaps another component on this face`,
                  ),
                  'warn',
                );
              } else {
                p.onDragFeedback(
                  `${fmtSurface(surf)} · U=${clamped.u} mm, V=${clamped.v} mm`,
                  'ok',
                );
              }
              requestRender();
            }
          }
          return;
        }

        if (activeDrag.kind === 'resize') {
          const minInner = p.spec.diameterMm + 24;
          const next = { ...activeDrag.startDims };
          if (activeDrag.axis === 'x' || activeDrag.axis === 'z') {
            if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
              if (activeDrag.axis === 'x') {
                const deltaMm = ((_hitPoint.x - activeDrag.startPoint.x) / MM) * 2;
                next.innerW = Math.max(minInner, Math.min(1200, Math.round(activeDrag.startDims.innerW + deltaMm)));
              } else {
                const deltaMm = ((_hitPoint.z - activeDrag.startPoint.z) / MM) * 2;
                next.innerD = Math.max(minInner, Math.min(1200, Math.round(activeDrag.startDims.innerD + deltaMm)));
              }
            }
          } else {
            const deltaPx = activeDrag.startPointerY - e.clientY;
            next.innerH = Math.max(
              p.spec.heightMm + 16,
              Math.min(420, Math.round(activeDrag.startDims.innerH + deltaPx * 0.65)),
            );
          }
          activeDrag.currentDims = next;
          p.onResizeEnclosure(next, false);
          p.onDragFeedback(
            activeDrag.axis === 'x'
              ? trRef.current(`箱体内宽 W = ${next.innerW} mm`, `Inner width W = ${next.innerW} mm`)
              : activeDrag.axis === 'z'
                ? trRef.current(`箱体内深 D = ${next.innerD} mm`, `Inner depth D = ${next.innerD} mm`)
                : trRef.current(`箱体内高 H = ${next.innerH} mm`, `Inner height H = ${next.innerH} mm`),
            'ok',
          );
          return;
        }

        // Batch row/column copy drag
        if (activeDrag.kind === 'cell_batch_copy') {
          if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
            const rawX = _hitPoint.x / MM;
            const rawZ = _hitPoint.z / MM;
            const dx = rawX - activeDrag.sourceX;
            const dz = rawZ - activeDrag.sourceZ;
            const { pitchX, pitchZ } = getPitch(p.spec, p.gapMm, p.gridPattern);
            const horiz = Math.abs(dx) >= Math.abs(dz);
            const stepCount = Math.min(
              10,
              Math.round(Math.abs(horiz ? dx : dz) / Math.max(1, horiz ? pitchX : pitchZ)),
            );

            if (stepCount <= 0) {
              activeDrag.candidates = [];
              activeDrag.valid = false;
              clearBatchGhosts();
              p.onDragFeedback(
                trRef.current(
                  '继续横向拖出整列(+S) 或纵向拖出整行(+P)',
                  'Keep dragging horizontally for columns (+S) or vertically for rows (+P)',
                ),
                'ok',
              );
              requestRender();
              return;
            }

            const sign = (horiz ? dx : dz) >= 0 ? 1 : -1;
            const layerIdx = activeDrag.layerIndex;
            const srcX = activeDrag.sourceX;
            const srcZ = activeDrag.sourceZ;
            const tol = (horiz ? pitchX : pitchZ) * 0.35;
            const templateCells = p.cells.filter((c) => {
              if ((c.layerIndex ?? 0) !== layerIdx) return false;
              return horiz
                ? Math.abs(c.x - srcX) <= tol
                : Math.abs(c.z - srcZ) <= tol;
            });

            const maxS = p.cells.reduce((m, c) => Math.max(m, c.seriesGroup), 1);
            const stamp = Date.now();
            const candidates: CellInstance[] = [];
            let hasCollision = false;
            let hasOut = false;

            for (let step = 1; step <= stepCount; step++) {
              templateCells.forEach((src, i) => {
                const nx = round2(horiz ? src.x + sign * step * pitchX : src.x);
                const nz = round2(horiz ? src.z : src.z + sign * step * pitchZ);
                const check = checkCandidatePlacement(nx, nz, p.cells, p.spec, p.enclosure);
                if (check.collidesCell) hasCollision = true;
                if (check.outOfBounds) hasOut = true;
                candidates.push({
                  id: `bcell_${stamp}_${step}_${i}`,
                  x: nx,
                  z: nz,
                  layerIndex: layerIdx,
                  seriesGroup: horiz ? maxS + step : src.seriesGroup,
                  polarity: horiz
                    ? step % 2 === 1
                      ? src.polarity === 'pos_up'
                        ? 'neg_up'
                        : 'pos_up'
                      : src.polarity
                    : src.polarity,
                });
              });
            }

            const valid = candidates.length > 0 && !hasCollision;
            const electricalText = horiz ? `+${stepCount}S` : `+${stepCount}P`;
            const label = trRef.current(
              `${horiz ? '横向整体复制' : '纵向整体复制'}：+${stepCount} ${horiz ? '列' : '行'}（共 ${candidates.length} 支 · ${electricalText}）`,
              `${horiz ? 'Horizontal batch copy' : 'Vertical batch copy'}: +${stepCount} ${horiz ? (stepCount > 1 ? 'cols' : 'col') : (stepCount > 1 ? 'rows' : 'row')} (${candidates.length} cells · ${electricalText})`,
            );
            activeDrag.candidates = candidates;
            activeDrag.valid = valid;
            activeDrag.label = label;

            updateBatchGhosts(candidates, valid && !hasOut, layerIdx);
            if (hasCollision) {
              p.onDragFeedback(
                trRef.current(
                  `${label} · 目标位置存在干涉，请拖向空旷侧`,
                  `${label} · Collision detected; drag to an open side`,
                ),
                'warn',
              );
            } else if (hasOut) {
              p.onDragFeedback(
                trRef.current(
                  `${label} · 超出箱体，释放后可点「自动贴合」`,
                  `${label} · Exceeds enclosure; click Auto-Fit after release`,
                ),
                'warn',
              );
            } else {
              p.onDragFeedback(label, 'ok');
            }
            requestRender();
          }
          return;
        }

        // Cell move or copy drag
        if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
          const rawX = _hitPoint.x / MM;
          const rawZ = _hitPoint.z / MM;
          const anchor = { x: activeDrag.sourceX, z: activeDrag.sourceZ };
          const snapped = snapToGrid(rawX, rawZ, p.spec, p.gapMm, p.gridPattern, anchor);

          const ignoreId = activeDrag.kind === 'cell_move' ? activeDrag.sourceId : undefined;
          const check = checkCandidatePlacement(
            snapped.x,
            snapped.z,
            p.cells,
            p.spec,
            p.enclosure,
            ignoreId,
          );
          const sameSpot =
            Math.abs(snapped.x - activeDrag.sourceX) < 0.2 && Math.abs(snapped.z - activeDrag.sourceZ) < 0.2;
          const valid = !check.collidesCell && !(activeDrag.kind === 'cell_copy' && sameSpot);

          activeDrag.targetX = snapped.x;
          activeDrag.targetZ = snapped.z;
          activeDrag.valid = valid;

          updateGhost(snapped.x, snapped.z, valid && !check.outOfBounds, {
            x: activeDrag.sourceX,
            z: activeDrag.sourceZ,
          });

          const dx = round2(snapped.x - activeDrag.sourceX);
          const dz = round2(snapped.z - activeDrag.sourceZ);
          if (check.collidesCell) {
            p.onDragFeedback(
              trRef.current(
                '与相邻电芯干涉，请拖至空位',
                'Collides with adjacent cell; drag to an empty slot',
              ),
              'warn',
            );
          } else if (check.outOfBounds) {
            p.onDragFeedback(
              trRef.current(
                `已超出箱体内壁 (ΔX ${dx}, ΔZ ${dz} mm) · 释放后可点「自动贴合」`,
                `Outside inner wall (ΔX ${dx}, ΔZ ${dz} mm) · Click Auto-Fit after release`,
              ),
              'warn',
            );
          } else if (sameSpot && activeDrag.kind === 'cell_copy') {
            p.onDragFeedback(
              trRef.current('向四周拖出以复制电芯', 'Drag outward to duplicate cell'),
              'ok',
            );
          } else {
            const gapTxt =
              check.nearestGapMm !== null
                ? ` · ${trRef.current('净距', 'Gap')} ${check.nearestGapMm.toFixed(1)} mm`
                : '';
            const act =
              activeDrag.kind === 'cell_copy'
                ? trRef.current('复制', 'Copy')
                : trRef.current('移动', 'Move');
            p.onDragFeedback(
              `${act} → ΔX ${dx >= 0 ? '+' : ''}${dx}, ΔZ ${dz >= 0 ? '+' : ''}${dz} mm${gapTxt}`,
              'ok',
            );
          }
          requestRender();
        }
        return;
      }

      // Throttled hover raycast
      const now = performance.now();
      if (now - lastHoverRaycast < 32) return;
      lastHoverRaycast = now;

      if (p.interactionMode === 'enclosure' && p.outlineEditActive && outlineHandles.length > 0) {
        const hits = _raycaster.intersectObjects(
          outlineHandles.map((h) => h.pick),
          false,
        );
        const key = hits.length > 0
          ? outlineHandles.find((h) => h.pick === hits[0].object)?.key ?? null
          : null;
        if (key !== hoveredOutlineKey) {
          hoveredOutlineKey = key;
          rebuildOutlineHandles();
          updateCursor();
        }
        return;
      }

      let nextAxis: 'x' | 'z' | 'y' | null = null;
      if (handlesLayer.visible && resizeHandles.length > 0) {
        const hHits = _raycaster.intersectObjects(
          resizeHandles.map((h) => h.mesh),
          false,
        );
        if (hHits.length > 0) {
          nextAxis = hHits[0].object.userData.resizeAxis as 'x' | 'z' | 'y';
        }
      }
      if (nextAxis !== hoveredAxis) {
        hoveredAxis = nextAxis;
        resizeHandles.forEach((h) => {
          h.mesh.material = h.axis === hoveredAxis ? sharedMats.handleActiveMat : h.baseMat;
        });
        updateCursor();
        requestRender();
      }

      if (p.interactionMode === 'component' && surfaceProxies.length > 0) {
        const proxyHits = _raycaster.intersectObjects(
          surfaceProxies.map((x) => x.mesh),
          false,
        );
        setProxyHighlight(
          proxyHits.length > 0
            ? (proxyHits[0].object.userData.surfaceId as string)
            : null,
          0.07,
        );
        requestRender();
      }

      if (!nextAxis) {
        const nextCell = instancedCells
          ? pickCellIdFast()
          : (() => {
              const cHits = _raycaster.intersectObjects(cellPickTargets, false);
              return cHits.length > 0 ? cellIdFromHit(cHits[0]) : null;
            })();
        if (nextCell !== hoveredCellId) {
          hoveredCellId = nextCell;
          updateSelectionRings();
          updateCursor();
        }
      } else if (hoveredCellId) {
        hoveredCellId = null;
        updateSelectionRings();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!activeDrag || activeDrag.pointerId !== e.pointerId) return;
      const dInfo = activeDrag;
      activeDrag = null;
      controls.enabled = true;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      ghostGroup.visible = false;
      clearBatchGhosts();
      guideLine.visible = false;
      propsRef.current.onDragFeedback(null);
      updateCursor();

      if (dInfo.kind === 'outline_drag') {
        flushOutlineApply();
        previewOutline = null;
        previewInvalid = false;
        if (dInfo.valid) {
          propsRef.current.onOutlineDrag?.(
            dInfo.currentOutline,
            dInfo.currentEnclosure,
            'commit',
            true,
          );
        } else {
          propsRef.current.onOutlineDrag?.(
            dInfo.startOutline,
            dInfo.startEnclosure,
            'revert',
            false,
          );
          propsRef.current.onDragFeedback(
            trRef.current(
              '轮廓不合法，已回退到拖动前',
              'Invalid outline; reverted to previous shape',
            ),
            'warn',
          );
          window.setTimeout(() => propsRef.current.onDragFeedback(null), 1600);
        }
        rebuildOutlineHandles();
      } else if (dInfo.kind === 'part_drag') {
        flushOutlineApply();
        propsRef.current.onEnclosurePartDrag?.(dInfo.currentPartial, 'commit');
        rebuildOutlineHandles();
      } else if (dInfo.kind === 'component_drag') {
        setProxyHighlight(null, 0);
        propsRef.current.onMoveComponent(
          dInfo.compId,
          dInfo.currentSurfaceId,
          dInfo.currentU,
          dInfo.currentV,
          true,
        );
      } else if (dInfo.kind === 'resize') {
        propsRef.current.onResizeEnclosure(dInfo.currentDims, true);
      } else if (dInfo.kind === 'cell_move') {
        const moved =
          Math.abs(dInfo.targetX - dInfo.sourceX) > 0.2 || Math.abs(dInfo.targetZ - dInfo.sourceZ) > 0.2;
        if (moved && dInfo.valid) {
          propsRef.current.onMoveCell(dInfo.sourceId, dInfo.targetX, dInfo.targetZ);
        }
      } else if (dInfo.kind === 'cell_copy') {
        const moved =
          Math.abs(dInfo.targetX - dInfo.sourceX) > 0.2 || Math.abs(dInfo.targetZ - dInfo.sourceZ) > 0.2;
        if (moved && dInfo.valid) {
          propsRef.current.onCopyCell(dInfo.sourceId, dInfo.targetX, dInfo.targetZ);
        }
      } else if (dInfo.kind === 'cell_batch_copy') {
        if (dInfo.valid && dInfo.candidates.length > 0) {
          propsRef.current.onBatchCopyCells?.(dInfo.candidates, dInfo.label);
        }
      }
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    // ResizeObserver for crisp container tracking
    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Helper exposed to React sync effects
    applyExplodeRef.current = () => {
      updateLayerOffsets();
      requestRender();
    };

    // Initial full build
    rebuildCells();
    rebuildHolders();
    rebuildBusbars();
    rebuildBms();
    rebuildWrap();
    rebuildEnclosure();
    rebuildCutouts();
    rebuildOutlineHandles();
    applyCameraPreset('iso');

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      disposeGroup(packRoot);
      floorGeo.dispose();
      floorMat.dispose();
      gridGeo.dispose();
      gridMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      ghostCyl.geometry.dispose();
      ghostRing.geometry.dispose();
      clearBatchGhosts();
      guideGeo.dispose();
      guideMat.dispose();
      Object.values(sharedMats).forEach((m) => m.dispose());
      if (screenTexCache) screenTexCache.dispose();
      textures.dispose();
      envRT.dispose();
      renderer.dispose();
      propsRef.current.onCanvasReady?.(null);
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    applyThemeRef.current(props.theme === 'dark');
  }, [props.theme]);

  // Reactive targeted scene updates (never tears down WebGL context!)
  useEffect(() => {
    rebuildCellsRef.current();
    rebuildHoldersRef.current();
    rebuildBusbarsRef.current();
    rebuildBmsRef.current();
    rebuildWrapRef.current();
    rebuildDimLinesRef.current();
    applyExplodeRef.current();
  }, [props.cells, props.spec, props.cellColorMode, props.visibility.numbers, perfMode]);

  useEffect(() => {
    updateRingsRef.current();
  }, [props.selectedCellId, props.wiringSourceId, props.highlightCellIds, props.clearance]);

  useEffect(() => {
    rebuildBusbarsRef.current();
    applyExplodeRef.current();
  }, [props.busbarConfig, props.manualLinks, props.visibility.busbars, props.visibility.currentFlow]);

  useEffect(() => {
    rebuildHoldersRef.current();
  }, [props.visibility.holders, props.outline]);

  useEffect(() => {
    rebuildBmsRef.current();
  }, [props.visibility.bms, props.enclosure, props.bmsModelId]);

  useEffect(() => {
    rebuildWrapRef.current();
  }, [props.visibility.wrap, props.enclosure]);

  useEffect(() => {
    rebuildCutoutsRef.current();
  }, [props.cutouts, props.enclosure, props.enclosureMode, props.outline, props.lid]);

  useEffect(() => {
    rebuildEnclosureRef.current();
  }, [
    props.enclosure,
    props.outline,
    props.lid,
    props.keepOuts,
    props.enclosureMode,
    props.enclosureFinish,
    props.enclosureShape,
    props.enclosureColors,
    props.sectionAxis,
    props.sectionPct,
    props.logoText,
  ]);

  useEffect(() => {
    rebuildComponentsRef.current();
  }, [
    props.components,
    props.componentValidations,
    props.selectedComponentId,
    props.enclosure,
    props.outline,
    props.lid,
    props.enclosureMode,
    props.stats,
    props.labelInfo,
  ]);

  useEffect(() => {
    rebuildDimLinesRef.current();
    requestRenderRef.current();
  }, [props.visibility.dimensions, props.visibility.labels]);

  useEffect(() => {
    applyExplodeRef.current();
  }, [props.explodeAmount]);

  useEffect(() => {
    if (props.autoRotate) requestRenderRef.current();
  }, [props.autoRotate, props.autoRotateSpeed]);

  useEffect(() => {
    requestRenderRef.current();
  }, [props.demoFrame, props.demoCameraActive]);

  useEffect(() => {
    updateCursorRef.current();
    rebuildOutlineHandlesRef.current();
    applyExplodeRef.current();
  }, [props.interactionMode, props.outlineEditActive, props.outlineSelection, props.outlineSnap, props.outlineLocks, props.keepOuts, props.lid]);

  useEffect(() => {
    if (props.cameraRequest) {
      applyCameraPresetRef.current(props.cameraRequest.preset);
    }
  }, [props.cameraRequest]);

  useEffect(() => {
    if (props.demoZoomCommand) {
      applyDemoZoomRef.current(props.demoZoomCommand.factor);
    }
  }, [props.demoZoomCommand]);

  useEffect(() => {
    requestRenderRef.current();
  }, [props.demoZoomScale, props.demoAspect]);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-(--muted-bg) text-(--ink)">
        <div className="rounded-xl border border-(--border) bg-(--surface) px-6 py-5 text-center shadow-sm">
          <p className="text-sm font-semibold">{tr('3D 渲染上下文已中断', '3D WebGL context lost')}</p>
          <p className="mt-1 text-xs text-(--muted)">
            {tr('请刷新页面以恢复交互式电池包视图。', 'Please refresh the page to restore the 3D viewport.')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Dedicated empty canvas mount — isolated from React DOM overlays */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Camera-synced X/Y/Z orientation gizmo (anchored inside 3D viewport bottom-left) */}
      <canvas
        ref={axisCanvasRef}
        width={128}
        height={128}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3.5 left-3.5 z-10 h-[66px] w-[66px] opacity-95"
      />

      {props.cells.length > 240 && (
        <div className="absolute bottom-3.5 right-3.5 z-10 flex items-center gap-2 rounded-lg border border-(--border) bg-(--surface)/92 px-2.5 py-1.5 text-[11px] text-(--ink-soft) shadow-xs">
          <span>
            {props.cells.length} {tr('支 · 性能档位 ', 'cells · Perf ')}
            {(() => {
              const rawTier = perfTierLabel(perfSettings(props.cells.length, perfMode).tier);
              return tr(rawTier, rawTier === '画质' ? 'Quality' : rawTier === '均衡' ? 'Balanced' : 'Fluid');
            })()}
            {perfMode === 'auto' ? tr('（自动降级）', ' (auto)') : ''}
          </span>
          <select
            aria-label={tr('性能档位', 'Performance tier')}
            className="rounded border border-(--border) bg-(--surface) px-1 py-0.5 text-[11px]"
            value={perfMode}
            onChange={(e) => {
              const v = e.target.value as PerfMode;
              setPerfMode(v);
              try {
                localStorage.setItem('openpack_perf_mode', v);
              } catch {
                // ignore storage failure
              }
            }}
          >
            <option value="auto">{tr('自动', 'Auto')}</option>
            <option value="fluid">{tr('流畅优先', 'Performance')}</option>
            <option value="quality">{tr('画质优先', 'Quality')}</option>
          </select>
        </div>
      )}

      {/* Clean projected CAD dimension & terminal labels positioned outside the cell cluster */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map((lbl) => {
          if (!lbl.visible) return null;
          let cls =
            'bg-(--surface)/92 text-(--ink-soft) border-(--border-strong) shadow-xs';
          if (lbl.tone === 'positive') {
            cls = 'bg-(--fail) text-white border-(--fail-border) shadow-sm';
          } else if (lbl.tone === 'negative') {
            cls = 'bg-(--accent-bg) text-white border-(--accent-border) shadow-sm';
          }
          return (
            <div
              key={lbl.id}
              style={{
                transform: `translate(-50%, -50%) translate3d(${lbl.x}px, ${lbl.y}px, 0)`,
              }}
              className={`absolute left-0 top-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none font-mono-num ${cls}`}
            >
              {lbl.text}
            </div>
          );
        })}
      </div>
    </div>
  );
}
