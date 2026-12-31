import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, PanelBottom, PanelLeft, PanelRight, PictureInPicture2, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

export type DockPanelId = 'layers' | 'projects' | 'properties' | 'health';
export type DockZone = 'left' | 'right' | 'bottom' | 'floating';

export interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DockPanelConfig {
  id: DockPanelId;
  zone: DockZone;
  lastDockZone: 'left' | 'right' | 'bottom';
  order: number;
  visible: boolean;
  floatRect: FloatingRect;
  zIndex: number;
}

export interface DockLayoutV2 {
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  panels: Record<DockPanelId, DockPanelConfig>;
}

export const PANEL_TITLES: Record<DockPanelId, string> = {
  layers: '层级',
  projects: '工程库',
  properties: '属性',
  health: '体检',
};

const PANEL_TITLES_EN: Record<DockPanelId, string> = {
  layers: 'Layers',
  projects: 'Projects',
  properties: 'Properties',
  health: 'DFM Health',
};

export const DOCK_STORAGE_KEY = 'openpack_studio_dock_v2';

export function createDefaultDockLayout(): DockLayoutV2 {
  return {
    leftWidth: 242,
    rightWidth: 320,
    bottomHeight: 210,
    panels: {
      layers: {
        id: 'layers',
        zone: 'left',
        lastDockZone: 'left',
        order: 0,
        visible: true,
        floatRect: { x: 80, y: 70, width: 260, height: 340 },
        zIndex: 31,
      },
      projects: {
        id: 'projects',
        zone: 'left',
        lastDockZone: 'left',
        order: 1,
        visible: true,
        floatRect: { x: 120, y: 120, width: 280, height: 380 },
        zIndex: 32,
      },
      properties: {
        id: 'properties',
        zone: 'right',
        lastDockZone: 'right',
        order: 0,
        visible: true,
        floatRect: { x: 520, y: 80, width: 330, height: 480 },
        zIndex: 33,
      },
      health: {
        id: 'health',
        zone: 'right',
        lastDockZone: 'right',
        order: 1,
        visible: true,
        floatRect: { x: 460, y: 260, width: 320, height: 280 },
        zIndex: 34,
      },
    },
  };
}

export function createFocusDockLayout(): DockLayoutV2 {
  const base = createDefaultDockLayout();
  base.panels.layers.visible = false;
  base.panels.projects.visible = false;
  base.panels.health.visible = false;
  base.panels.properties.visible = true;
  base.panels.properties.zone = 'right';
  return base;
}

export function createBottomDockLayout(): DockLayoutV2 {
  const base = createDefaultDockLayout();
  base.panels.layers.zone = 'left';
  base.panels.layers.lastDockZone = 'left';
  base.panels.layers.order = 0;
  base.panels.projects.zone = 'bottom';
  base.panels.projects.lastDockZone = 'bottom';
  base.panels.projects.order = 0;
  base.panels.health.zone = 'bottom';
  base.panels.health.lastDockZone = 'bottom';
  base.panels.health.order = 1;
  base.panels.properties.zone = 'right';
  base.panels.properties.lastDockZone = 'right';
  base.panels.properties.order = 0;
  base.bottomHeight = 220;
  return base;
}

export function loadDockLayout(): DockLayoutV2 {
  const fallback = createDefaultDockLayout();
  try {
    const raw = localStorage.getItem(DOCK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DockLayoutV2>;
    const panels = { ...fallback.panels };
    (Object.keys(fallback.panels) as DockPanelId[]).forEach((id) => {
      const p = parsed.panels?.[id];
      if (!p) return;
      const validZone: DockZone =
        p.zone === 'left' || p.zone === 'right' || p.zone === 'bottom' || p.zone === 'floating'
          ? p.zone
          : fallback.panels[id].zone;
      const validLast: 'left' | 'right' | 'bottom' =
        p.lastDockZone === 'left' || p.lastDockZone === 'right' || p.lastDockZone === 'bottom'
          ? p.lastDockZone
          : fallback.panels[id].lastDockZone;
      panels[id] = {
        id,
        zone: validZone,
        lastDockZone: validLast,
        order: typeof p.order === 'number' ? p.order : fallback.panels[id].order,
        visible: typeof p.visible === 'boolean' ? p.visible : true,
        floatRect: {
          x: Math.max(8, p.floatRect?.x ?? fallback.panels[id].floatRect.x),
          y: Math.max(8, p.floatRect?.y ?? fallback.panels[id].floatRect.y),
          width: Math.max(210, Math.min(680, p.floatRect?.width ?? fallback.panels[id].floatRect.width)),
          height: Math.max(160, Math.min(760, p.floatRect?.height ?? fallback.panels[id].floatRect.height)),
        },
        zIndex: typeof p.zIndex === 'number' ? p.zIndex : fallback.panels[id].zIndex,
      };
    });
    return {
      leftWidth: Math.max(190, Math.min(380, parsed.leftWidth ?? fallback.leftWidth)),
      rightWidth: Math.max(240, Math.min(480, parsed.rightWidth ?? fallback.rightWidth)),
      bottomHeight: Math.max(140, Math.min(380, parsed.bottomHeight ?? fallback.bottomHeight)),
      panels,
    };
  } catch {
    return fallback;
  }
}

interface DropTarget {
  zone: DockZone;
  insertIndex: number; // used for left / right / bottom
}

interface ActiveDrag {
  panelId: DockPanelId;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  moved: boolean;
  offsetX: number;
  offsetY: number;
  originZone: DockZone;
  dropTarget: DropTarget | null;
}

interface ActiveResize {
  kind: 'left' | 'right' | 'bottom' | 'float';
  panelId?: DockPanelId;
  startX: number;
  startY: number;
  startVal: number;
  startH?: number;
}

interface DockWorkspaceProps {
  layout: DockLayoutV2;
  onChangeLayout: React.Dispatch<React.SetStateAction<DockLayoutV2>>;
  renderViewport: () => React.ReactNode;
  renderPanelBody: (id: DockPanelId) => React.ReactNode;
}

function sortedPanelsInZone(layout: DockLayoutV2, zone: DockZone): DockPanelConfig[] {
  return (Object.values(layout.panels) as DockPanelConfig[])
    .filter((p) => p.visible && p.zone === zone)
    .sort((a, b) => a.order - b.order);
}

function normalizeZoneOrders(
  panels: Record<DockPanelId, DockPanelConfig>,
  zone: 'left' | 'right' | 'bottom',
  excludeId?: DockPanelId,
) {
  const list = (Object.values(panels) as DockPanelConfig[])
    .filter((p) => p.zone === zone && p.id !== excludeId)
    .sort((a, b) => a.order - b.order);
  list.forEach((item, idx) => {
    panels[item.id] = { ...panels[item.id], order: idx };
  });
}

export function DockWorkspace({
  layout,
  onChangeLayout,
  renderViewport,
  renderPanelBody,
}: DockWorkspaceProps) {
  const { isEn, tr } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const resizeRef = useRef<ActiveResize | null>(null);
  const layoutRef = useRef<DockLayoutV2>(layout);
  layoutRef.current = layout;

  const leftPanels = useMemo(() => sortedPanelsInZone(layout, 'left'), [layout]);
  const rightPanels = useMemo(() => sortedPanelsInZone(layout, 'right'), [layout]);
  const bottomPanels = useMemo(() => sortedPanelsInZone(layout, 'bottom'), [layout]);
  const floatingPanels = useMemo(() => sortedPanelsInZone(layout, 'floating'), [layout]);

  const bringToFront = useCallback(
    (panelId: DockPanelId) => {
      onChangeLayout((prev) => {
        const maxZ = Object.values(prev.panels).reduce((m, p) => Math.max(m, p.zIndex), 30);
        if (prev.panels[panelId].zIndex === maxZ) return prev;
        return {
          ...prev,
          panels: {
            ...prev.panels,
            [panelId]: { ...prev.panels[panelId], zIndex: maxZ + 1 },
          },
        };
      });
    },
    [onChangeLayout],
  );

  const toggleClosePanel = useCallback(
    (panelId: DockPanelId) => {
      onChangeLayout((prev) => ({
        ...prev,
        panels: {
          ...prev.panels,
          [panelId]: { ...prev.panels[panelId], visible: false },
        },
      }));
    },
    [onChangeLayout],
  );

  const movePanelToZone = useCallback(
    (panelId: DockPanelId, targetZone: DockZone, insertIndex?: number, floatPos?: { x: number; y: number }) => {
      onChangeLayout((prev) => {
        const nextPanels: Record<DockPanelId, DockPanelConfig> = { ...prev.panels };
        const maxZ = Object.values(prev.panels).reduce((m, p) => Math.max(m, p.zIndex), 30);
        const current = nextPanels[panelId];

        if (targetZone === 'floating') {
          const rect = containerRef.current?.getBoundingClientRect();
          const maxW = Math.max(240, (rect?.width ?? 1000) - current.floatRect.width - 12);
          const maxH = Math.max(200, (rect?.height ?? 700) - current.floatRect.height - 12);
          const fx = floatPos ? Math.max(8, Math.min(maxW, floatPos.x)) : current.floatRect.x;
          const fy = floatPos ? Math.max(8, Math.min(maxH, floatPos.y)) : current.floatRect.y;
          nextPanels[panelId] = {
            ...current,
            zone: 'floating',
            lastDockZone: current.zone !== 'floating' ? current.zone : current.lastDockZone,
            visible: true,
            floatRect: { ...current.floatRect, x: fx, y: fy },
            zIndex: maxZ + 1,
          };
          return { ...prev, panels: nextPanels };
        }

        // Insert into left / right / bottom
        const existingInZone = (Object.values(nextPanels) as DockPanelConfig[])
          .filter((p) => p.visible && p.zone === targetZone && p.id !== panelId)
          .sort((a, b) => a.order - b.order);

        const idx =
          typeof insertIndex === 'number'
            ? Math.max(0, Math.min(existingInZone.length, insertIndex))
            : existingInZone.length;

        const orderedIds = existingInZone.map((p) => p.id);
        orderedIds.splice(idx, 0, panelId);

        orderedIds.forEach((id, i) => {
          nextPanels[id] = {
            ...nextPanels[id],
            zone: targetZone,
            lastDockZone: targetZone,
            order: i,
            visible: true,
          };
        });

        (['left', 'right', 'bottom'] as const).forEach((z) => {
          if (z !== targetZone) normalizeZoneOrders(nextPanels, z);
        });

        return { ...prev, panels: nextPanels };
      });
    },
    [onChangeLayout],
  );

  const computeDropTarget = useCallback((clientX: number, clientY: number, panelId: DockPanelId): DropTarget => {
    const container = containerRef.current;
    if (!container) return { zone: 'floating', insertIndex: 0 };
    const rect = container.getBoundingClientRect();
    const rx = clientX - rect.left;
    const ry = clientY - rect.top;
    const edgeW = Math.min(180, rect.width * 0.2);
    const edgeH = Math.min(130, rect.height * 0.22);

    const curLayout = layoutRef.current;

    if (rx <= edgeW) {
      const peers = sortedPanelsInZone(curLayout, 'left').filter((p) => p.id !== panelId);
      const frac = ry / Math.max(1, rect.height);
      const insertIndex = peers.length === 0 ? 0 : Math.min(peers.length, Math.round(frac * peers.length));
      return { zone: 'left', insertIndex };
    }
    if (rx >= rect.width - edgeW) {
      const peers = sortedPanelsInZone(curLayout, 'right').filter((p) => p.id !== panelId);
      const frac = ry / Math.max(1, rect.height);
      const insertIndex = peers.length === 0 ? 0 : Math.min(peers.length, Math.round(frac * peers.length));
      return { zone: 'right', insertIndex };
    }
    if (ry >= rect.height - edgeH) {
      const peers = sortedPanelsInZone(curLayout, 'bottom').filter((p) => p.id !== panelId);
      const frac = rx / Math.max(1, rect.width);
      const insertIndex = peers.length === 0 ? 0 : Math.min(peers.length, Math.round(frac * peers.length));
      return { zone: 'bottom', insertIndex };
    }
    return { zone: 'floating', insertIndex: 0 };
  }, []);

  // Global pointer listeners for drag & resize
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      // 1. Handle splitter / float resize
      const rs = resizeRef.current;
      if (rs) {
        if (rs.kind === 'left') {
          const next = Math.max(190, Math.min(380, rs.startVal + (e.clientX - rs.startX)));
          onChangeLayout((prev) => ({ ...prev, leftWidth: next }));
        } else if (rs.kind === 'right') {
          const next = Math.max(240, Math.min(480, rs.startVal - (e.clientX - rs.startX)));
          onChangeLayout((prev) => ({ ...prev, rightWidth: next }));
        } else if (rs.kind === 'bottom') {
          const next = Math.max(140, Math.min(380, rs.startVal - (e.clientY - rs.startY)));
          onChangeLayout((prev) => ({ ...prev, bottomHeight: next }));
        } else if (rs.kind === 'float' && rs.panelId) {
          const pid = rs.panelId;
          const nw = Math.max(210, Math.min(680, rs.startVal + (e.clientX - rs.startX)));
          const nh = Math.max(160, Math.min(760, (rs.startH ?? 300) + (e.clientY - rs.startY)));
          onChangeLayout((prev) => ({
            ...prev,
            panels: {
              ...prev.panels,
              [pid]: {
                ...prev.panels[pid],
                floatRect: { ...prev.panels[pid].floatRect, width: nw, height: nh },
              },
            },
          }));
        }
        return;
      }

      // 2. Handle panel drag
      const d = dragRef.current;
      if (!d) return;
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const moved = d.moved || dist >= 6;
      const dropTarget = moved ? computeDropTarget(e.clientX, e.clientY, d.panelId) : null;

      // If dragging an already-floating window, update position live immediately
      if (moved && d.originZone === 'floating') {
        const container = containerRef.current?.getBoundingClientRect();
        const fx = e.clientX - (container?.left ?? 0) - d.offsetX;
        const fy = e.clientY - (container?.top ?? 0) - d.offsetY;
        const maxW = Math.max(220, (container?.width ?? 1000) - 80);
        const maxH = Math.max(180, (container?.height ?? 700) - 50);
        onChangeLayout((prev) => ({
          ...prev,
          panels: {
            ...prev.panels,
            [d.panelId]: {
              ...prev.panels[d.panelId],
              floatRect: {
                ...prev.panels[d.panelId].floatRect,
                x: Math.max(6, Math.min(maxW, fx)),
                y: Math.max(6, Math.min(maxH, fy)),
              },
            },
          },
        }));
      }

      const next: ActiveDrag = { ...d, curX: e.clientX, curY: e.clientY, moved, dropTarget };
      dragRef.current = next;
      setDrag(next);
      if (moved) document.body.style.cursor = 'grabbing';
    };

    const onUp = () => {
      if (resizeRef.current) {
        resizeRef.current = null;
        document.body.style.cursor = '';
        return;
      }
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setDrag(null);
      document.body.style.cursor = '';

      if (d.moved && d.dropTarget) {
        if (d.dropTarget.zone === 'floating') {
          const container = containerRef.current?.getBoundingClientRect();
          const fx = d.curX - (container?.left ?? 0) - d.offsetX;
          const fy = d.curY - (container?.top ?? 0) - d.offsetY;
          movePanelToZone(d.panelId, 'floating', 0, { x: fx, y: fy });
        } else {
          movePanelToZone(d.panelId, d.dropTarget.zone, d.dropTarget.insertIndex);
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [computeDropTarget, movePanelToZone, onChangeLayout]);

  const startPanelDrag = (panelId: DockPanelId, e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0) return;
    const panelEl = (e.currentTarget as HTMLElement).closest('[data-dock-card]') as HTMLElement | null;
    const rect = panelEl?.getBoundingClientRect();
    const offsetX = rect ? Math.min(rect.width - 24, Math.max(16, e.clientX - rect.left)) : 60;
    const offsetY = rect ? Math.min(28, Math.max(8, e.clientY - rect.top)) : 16;

    bringToFront(panelId);
    const next: ActiveDrag = {
      panelId,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      moved: false,
      offsetX,
      offsetY,
      originZone: layout.panels[panelId].zone,
      dropTarget: null,
    };
    dragRef.current = next;
    setDrag(next);
  };

  const renderPanelCard = (cfg: DockPanelConfig, isFloating: boolean) => {
    const isDraggingThis = drag?.moved && drag.panelId === cfg.id;
    const title = isEn ? PANEL_TITLES_EN[cfg.id] : PANEL_TITLES[cfg.id];
    const isProperties = cfg.id === 'properties';

    return (
      <section
        key={cfg.id}
        data-dock-card={cfg.id}
        onPointerDown={() => isFloating && bringToFront(cfg.id)}
        style={
          isFloating
            ? {
                left: cfg.floatRect.x,
                top: cfg.floatRect.y,
                width: cfg.floatRect.width,
                height: cfg.floatRect.height,
                zIndex: cfg.zIndex,
              }
            : undefined
        }
        className={`studio-panel flex min-h-0 flex-col overflow-hidden rounded-xl transition-opacity ${
          isFloating
            ? 'absolute shadow-[0_14px_38px_rgba(15,23,42,0.22)] ring-1 ring-(--border-strong)'
            : isProperties
              ? 'flex-[1.55]'
              : cfg.id === 'health' && cfg.zone !== 'bottom'
                ? 'max-h-[280px] min-h-[150px] flex-1'
                : 'flex-1'
        } ${isDraggingThis && !isFloating ? 'opacity-45' : 'opacity-100'}`}
      >
        {/* Draggable Header Bar */}
        <div
          onPointerDown={(e) => startPanelDrag(cfg.id, e)}
          onDoubleClick={() => {
            if (isFloating) movePanelToZone(cfg.id, cfg.lastDockZone);
            else movePanelToZone(cfg.id, 'floating');
          }}
          title={tr(
            '拖动标题栏可停靠到左 / 右 / 底部或拖出为浮动窗口（双击切换浮动）',
            'Drag header to dock left / right / bottom or float (double-click to toggle)',
          )}
          className="flex h-9 shrink-0 cursor-grab select-none items-center justify-between gap-1 border-b border-(--divider) bg-(--header) px-2.5 active:cursor-grabbing"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <GripVertical className="h-3.5 w-3.5 shrink-0 text-(--faint)" />
            <span className="truncate text-[13px] font-semibold text-(--ink)">{title}</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {isFloating ? (
              <button
                type="button"
                title={tr(
                  `停靠回${cfg.lastDockZone === 'left' ? '左侧' : cfg.lastDockZone === 'right' ? '右侧' : '底部'}`,
                  `Dock to ${cfg.lastDockZone}`,
                )}
                onClick={() => movePanelToZone(cfg.id, cfg.lastDockZone)}
                className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
              >
                {cfg.lastDockZone === 'left' ? (
                  <PanelLeft className="h-3.5 w-3.5" />
                ) : cfg.lastDockZone === 'right' ? (
                  <PanelRight className="h-3.5 w-3.5" />
                ) : (
                  <PanelBottom className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <button
                type="button"
                title={tr('浮动窗口', 'Float panel')}
                onClick={() => movePanelToZone(cfg.id, 'floating')}
                className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--accent-soft) hover:text-(--accent)"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title={tr('关闭面板', 'Close panel')}
              onClick={() => toggleClosePanel(cfg.id)}
              className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--chip) hover:text-(--ink)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={`min-h-0 flex-1 ${isProperties ? 'overflow-hidden' : 'cad-scroll overflow-y-auto'}`}>
          {renderPanelBody(cfg.id)}
        </div>

        {/* Floating Bottom-Right Resize Grip */}
        {isFloating && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              bringToFront(cfg.id);
              resizeRef.current = {
                kind: 'float',
                panelId: cfg.id,
                startX: e.clientX,
                startY: e.clientY,
                startVal: cfg.floatRect.width,
                startH: cfg.floatRect.height,
              };
              document.body.style.cursor = 'nwse-resize';
            }}
            title={tr('拖动调整窗口大小', 'Drag to resize')}
            className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize"
          >
            <svg viewBox="0 0 12 12" className="h-full w-full text-(--faint)">
              <path d="M10 2L2 10M10 6L6 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </section>
    );
  };

  const showDropOverlay = Boolean(drag?.moved && drag.dropTarget);
  const dropZone = drag?.dropTarget?.zone;

  return (
    <div ref={containerRef} className="relative flex min-w-0 flex-1 gap-2 overflow-hidden p-2">
      {/* Left Dock Column */}
      {leftPanels.length > 0 && (
        <>
          <div
            style={{ width: layout.leftWidth }}
            className="hidden shrink-0 flex-col gap-2 overflow-hidden lg:flex"
          >
            {leftPanels.map((cfg) => renderPanelCard(cfg, false))}
          </div>
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={(e) => {
              e.preventDefault();
              resizeRef.current = { kind: 'left', startX: e.clientX, startY: e.clientY, startVal: layout.leftWidth };
              document.body.style.cursor = 'col-resize';
            }}
            className="dock-splitter hidden w-1.5 shrink-0 cursor-col-resize rounded lg:block"
          />
        </>
      )}

      {/* Center Column: 3D Viewport + Optional Bottom Dock */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden">
        <div className="flex min-h-0 flex-1 overflow-hidden">{renderViewport()}</div>

        {bottomPanels.length > 0 && (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              onPointerDown={(e) => {
                e.preventDefault();
                resizeRef.current = {
                  kind: 'bottom',
                  startX: e.clientX,
                  startY: e.clientY,
                  startVal: layout.bottomHeight,
                };
                document.body.style.cursor = 'row-resize';
              }}
              className="dock-splitter-h h-1.5 shrink-0 cursor-row-resize rounded"
            />
            <div
              style={{ height: layout.bottomHeight }}
              className="flex shrink-0 gap-2 overflow-hidden"
            >
              {bottomPanels.map((cfg) => renderPanelCard(cfg, false))}
            </div>
          </>
        )}
      </div>

      {/* Right Dock Column */}
      {rightPanels.length > 0 && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={(e) => {
              e.preventDefault();
              resizeRef.current = { kind: 'right', startX: e.clientX, startY: e.clientY, startVal: layout.rightWidth };
              document.body.style.cursor = 'col-resize';
            }}
            className="dock-splitter hidden w-1.5 shrink-0 cursor-col-resize rounded md:block"
          />
          <div
            style={{ width: layout.rightWidth }}
            className="hidden shrink-0 flex-col gap-2 overflow-hidden md:flex"
          >
            {rightPanels.map((cfg) => renderPanelCard(cfg, false))}
          </div>
        </>
      )}

      {/* Floating Windows Layer */}
      {floatingPanels.map((cfg) => renderPanelCard(cfg, true))}

      {/* Drop Zone Overlay while dragging any panel */}
      {showDropOverlay && (
        <div className="pointer-events-none absolute inset-0 z-50">
          {/* Left Drop Zone */}
          <div
            className={`absolute bottom-3 left-3 top-3 flex w-[170px] items-center justify-center rounded-xl border-2 border-dashed text-[13px] font-semibold transition-all ${
              dropZone === 'left'
                ? 'border-(--accent) bg-(--accent-bg)/15 text-(--accent)'
                : 'border-(--border-strong)/60 bg-(--surface)/40 text-(--ink-2)'
            }`}
          >
            <span className="rounded-lg bg-(--surface)/90 px-3 py-1.5 shadow-sm">{tr('停靠左侧', 'Dock left')}</span>
          </div>

          {/* Right Drop Zone */}
          <div
            className={`absolute bottom-3 right-3 top-3 flex w-[170px] items-center justify-center rounded-xl border-2 border-dashed text-[13px] font-semibold transition-all ${
              dropZone === 'right'
                ? 'border-(--accent) bg-(--accent-bg)/15 text-(--accent)'
                : 'border-(--border-strong)/60 bg-(--surface)/40 text-(--ink-2)'
            }`}
          >
            <span className="rounded-lg bg-(--surface)/90 px-3 py-1.5 shadow-sm">{tr('停靠右侧', 'Dock right')}</span>
          </div>

          {/* Bottom Drop Zone */}
          <div
            className={`absolute bottom-3 left-[190px] right-[190px] flex h-[110px] items-center justify-center rounded-xl border-2 border-dashed text-[13px] font-semibold transition-all ${
              dropZone === 'bottom'
                ? 'border-(--accent) bg-(--accent-bg)/15 text-(--accent)'
                : 'border-(--border-strong)/60 bg-(--surface)/40 text-(--ink-2)'
            }`}
          >
            <span className="rounded-lg bg-(--surface)/90 px-3 py-1.5 shadow-sm">{tr('停靠底部', 'Dock bottom')}</span>
          </div>

          {/* Floating hint badge in center */}
          {dropZone === 'floating' && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-(--accent-border) bg-(--surface)/95 px-4 py-2 text-[13px] font-semibold text-(--accent) shadow-lg">
              {tr('松开转为自由浮动窗口', 'Release to float panel')}
            </div>
          )}
        </div>
      )}

      {/* Drag Preview Ghost when dragging a docked panel */}
      {drag?.moved && drag.originZone !== 'floating' && (
        <div
          style={{ left: drag.curX - drag.offsetX, top: drag.curY - 16 }}
          className="pointer-events-none fixed z-[60] flex items-center gap-1.5 rounded-lg border border-(--accent) bg-(--surface)/95 px-3 py-1.5 text-[12.5px] font-semibold text-(--accent) shadow-[0_8px_24px_rgba(29,78,216,0.22)]"
        >
          <GripVertical className="h-3.5 w-3.5" />
          <span>{isEn ? PANEL_TITLES_EN[drag.panelId] : PANEL_TITLES[drag.panelId]}</span>
        </div>
      )}
    </div>
  );
}
