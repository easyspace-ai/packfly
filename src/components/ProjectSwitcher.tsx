import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { SavedPackProject } from './StudioPanels';
import { useI18n } from '../contexts/I18nContext';

interface ProjectSwitcherProps {
  activeProjectId: string;
  projectName: string;
  activeSummary: string;
  activeParallelLabel: string;
  projects: SavedPackProject[];
  onRenameActive: (nextName: string) => void;
  onSwitchProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onOpenNewProject: () => void;
}

function formatRelativeTime(ts: number, isEn: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return isEn ? 'just now' : '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isEn ? `${diffMin}m ago` : `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isEn ? `${diffHr}h ago` : `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return isEn ? `${diffDay}d ago` : `${diffDay} 天前`;
}

export function ProjectSwitcher({
  activeProjectId,
  projectName,
  activeSummary,
  activeParallelLabel,
  projects,
  onRenameActive,
  onSwitchProject,
  onDuplicateProject,
  onDeleteProject,
  onOpenNewProject,
}: ProjectSwitcherProps) {
  const { isEn, tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setEditing(false);
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={tr('切换或管理多个设计方案', 'Switch or manage design projects')}
        className={`flex max-w-[230px] items-center gap-2 rounded-lg border px-2.5 py-1 text-[12.5px] transition-colors ${
          open
            ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
            : 'border-(--border) bg-(--surface-2) text-(--ink) hover:border-(--accent-border) hover:bg-(--surface)'
        }`}
      >
        <span className="truncate font-semibold">{projectName || tr('未命名方案', 'Untitled Pack')}</span>
        <span className="hidden shrink-0 rounded bg-(--surface)/90 px-1.5 py-0.5 font-mono-num text-[10.5px] font-semibold text-(--accent) ring-1 ring-(--accent-border) sm:inline">
          {activeParallelLabel}
        </span>
        {projects.length > 1 && (
          <span className="shrink-0 rounded-full bg-(--chip) px-1.5 py-0.2 font-mono-num text-[10.5px] font-semibold text-(--ink-2)">
            {projects.length}
          </span>
        )}
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-(--muted) transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-10 z-50 w-[310px] overflow-hidden rounded-xl border border-(--border) bg-(--surface) shadow-[0_14px_38px_rgba(15,23,42,0.16)]">
          <div className="border-b border-(--divider) bg-(--header) px-3 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-(--muted)">
              <span className="flex items-center gap-1">
                <FolderOpen className="h-3.5 w-3.5" />
                {tr('当前方案（自动保存）', 'Active project (auto-saved)')}
              </span>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-(--accent) hover:bg-(--accent-soft)"
              >
                <Pencil className="h-3 w-3" />
                <span>{editing ? tr('完成', 'Done') : tr('重命名', 'Rename')}</span>
              </button>
            </div>
            {editing ? (
              <input
                ref={inputRef}
                type="text"
                value={projectName}
                onChange={(e) => onRenameActive(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setEditing(false);
                }}
                className="w-full rounded-md border border-(--accent-border) bg-(--surface) px-2.5 py-1 text-[12.5px] font-semibold text-(--ink) focus:outline-none"
              />
            ) : (
              <div className="truncate text-[12.5px] font-semibold text-(--ink)">{projectName}</div>
            )}
            <div className="mt-0.5 truncate font-mono-num text-[11px] text-(--muted)">{activeSummary}</div>
          </div>

          <div className="cad-scroll max-h-[260px] overflow-y-auto p-1.5">
            {projects.length === 0 ? (
              <div className="px-3 py-4 text-center text-[12px] text-(--muted)">
                {tr('暂无其他方案', 'No saved projects yet')}
              </div>
            ) : (
              <div className="space-y-0.5">
                {projects.map((p) => {
                  const active = p.id === activeProjectId;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (!active) onSwitchProject(p.id);
                        setOpen(false);
                      }}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                        active ? 'bg-(--accent-soft)' : 'hover:bg-(--header)'
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                          {active && <Check className="h-3.5 w-3.5 text-(--accent)" />}
                        </span>
                        <div className="min-w-0">
                          <div className={`truncate text-[12.5px] font-semibold ${active ? 'text-(--accent)' : 'text-(--ink)'}`}>
                            {p.name}
                          </div>
                          <div className="truncate font-mono-num text-[11px] text-(--muted)">
                            {p.summary} · {formatRelativeTime(p.updatedAt, isEn)}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          title={tr('创建副本', 'Duplicate')}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateProject(p.id);
                          }}
                          className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--surface) hover:text-(--accent)"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            title={tr('删除方案', 'Delete project')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteProject(p.id);
                            }}
                            className="rounded-md p-1 text-(--muted) transition-colors hover:bg-(--fail-soft) hover:text-(--fail)"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-(--divider) bg-(--header) p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenNewProject();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-(--accent-bg) py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-(--accent-bg-hover)"
            >
              <Plus className="h-4 w-4" />
              <span>{tr('新建设计方案', 'New project')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
