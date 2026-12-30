import { SavedPackProject } from '../types/pack';

/** 工程库在浏览器 localStorage 中的键名（无后端，换机靠 JSON 导入/导出）。 */
export const PROJECTS_KEY = 'openpack_studio_projects_v1';
export const ACTIVE_PROJECT_KEY = 'openpack_studio_active_project_v1';

/** 读取本地工程列表；数据损坏或缺失时返回空数组，不抛错。 */
export function loadSavedProjects(): SavedPackProject[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 当前时间 HH:MM:SS，用于保存/操作时间戳展示。 */
export function formatTimeNow() {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}
