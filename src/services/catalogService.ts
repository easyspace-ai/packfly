import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { CellSpec, EnclosureComponentSpec, EnclosureComponentType } from '../types/pack';
import { BMS_MODELS, type BmsModel } from '../data/bmsLibrary';
import { CELL_SPECS } from '../utils/packMath';
import { COMPONENT_SPECS } from '../utils/enclosureComponents';

export interface CatalogCellRecord {
  id: string;
  name: string;
  enabled: boolean;
  spec: CellSpec;
  updatedAt?: number;
}

export interface CatalogBmsRecord {
  id: string;
  label: string;
  enabled: boolean;
  model: BmsModel;
  updatedAt?: number;
}

export interface CatalogComponentRecord {
  id: string;
  name: string;
  enabled: boolean;
  modelUrl?: string;
  thumbnailUrl?: string;
  defaultPriceCny?: number;
  spec: EnclosureComponentSpec;
  updatedAt?: number;
}

export interface LeadRecord {
  id: string;
  name: string;
  company: string;
  contact: string;
  planInterest: string;
  message: string;
  createdAt: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

export function normalizeCatalogId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

function toMs(ts: unknown): number {
  if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function listCatalogCells(includeDisabled = false): Promise<CatalogCellRecord[]> {
  const path = 'catalog_cells';
  try {
    const col = collection(db, path);
    const q = includeDisabled
      ? query(col, limit(150))
      : query(col, where('enabled', '==', true), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const r = d.data();
      return {
        id: String(r.id || d.id),
        name: String(r.name || ''),
        enabled: Boolean(r.enabled),
        spec: r.spec as CellSpec,
        updatedAt: toMs(r.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCatalogCell(record: CatalogCellRecord): Promise<void> {
  const id = normalizeCatalogId(record.id, 'cell');
  const path = `catalog_cells/${id}`;
  try {
    await setDoc(doc(db, 'catalog_cells', id), {
      id,
      name: record.name.trim().slice(0, 120) || id,
      enabled: Boolean(record.enabled),
      spec: stripUndefined({ ...record.spec, id }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogCell(id: string): Promise<void> {
  const cleanId = normalizeCatalogId(id, 'cell');
  const path = `catalog_cells/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'catalog_cells', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCatalogBms(includeDisabled = false): Promise<CatalogBmsRecord[]> {
  const path = 'catalog_bms';
  try {
    const col = collection(db, path);
    const q = includeDisabled
      ? query(col, limit(150))
      : query(col, where('enabled', '==', true), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const r = d.data();
      return {
        id: String(r.id || d.id),
        label: String(r.label || ''),
        enabled: Boolean(r.enabled),
        model: r.model as BmsModel,
        updatedAt: toMs(r.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCatalogBms(record: CatalogBmsRecord): Promise<void> {
  const id = normalizeCatalogId(record.id, 'bms');
  const path = `catalog_bms/${id}`;
  try {
    await setDoc(doc(db, 'catalog_bms', id), {
      id,
      label: record.label.trim().slice(0, 120) || id,
      enabled: Boolean(record.enabled),
      model: stripUndefined({ ...record.model, id }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogBms(id: string): Promise<void> {
  const cleanId = normalizeCatalogId(id, 'bms');
  const path = `catalog_bms/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'catalog_bms', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCatalogComponents(includeDisabled = false): Promise<CatalogComponentRecord[]> {
  const path = 'catalog_components';
  try {
    const col = collection(db, path);
    const q = includeDisabled
      ? query(col, limit(150))
      : query(col, where('enabled', '==', true), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const r = d.data();
      return {
        id: String(r.id || d.id),
        name: String(r.name || ''),
        enabled: Boolean(r.enabled),
        modelUrl: typeof r.modelUrl === 'string' ? r.modelUrl : '',
        thumbnailUrl: typeof r.thumbnailUrl === 'string' ? r.thumbnailUrl : '',
        defaultPriceCny: typeof r.defaultPriceCny === 'number' ? r.defaultPriceCny : undefined,
        spec: r.spec as EnclosureComponentSpec,
        updatedAt: toMs(r.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCatalogComponent(record: CatalogComponentRecord): Promise<void> {
  const id = normalizeCatalogId(record.id, 'comp');
  const path = `catalog_components/${id}`;
  const payload: Record<string, unknown> = {
    id,
    name: record.name.trim().slice(0, 120) || id,
    enabled: Boolean(record.enabled),
    spec: stripUndefined(record.spec),
    updatedAt: serverTimestamp(),
  };
  if (record.modelUrl?.trim()) payload.modelUrl = record.modelUrl.trim().slice(0, 500);
  if (record.thumbnailUrl?.trim()) payload.thumbnailUrl = record.thumbnailUrl.trim().slice(0, 500);
  if (typeof record.defaultPriceCny === 'number' && Number.isFinite(record.defaultPriceCny) && record.defaultPriceCny >= 0) {
    payload.defaultPriceCny = record.defaultPriceCny;
  }
  try {
    await setDoc(doc(db, 'catalog_components', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogComponent(id: string): Promise<void> {
  const cleanId = normalizeCatalogId(id, 'comp');
  const path = `catalog_components/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'catalog_components', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listLeads(): Promise<LeadRecord[]> {
  const path = 'leads';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const r = d.data();
      return {
        id: d.id,
        name: String(r.name || ''),
        company: String(r.company || ''),
        contact: String(r.contact || ''),
        planInterest: String(r.planInterest || 'demo'),
        message: String(r.message || ''),
        createdAt: toMs(r.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteLead(id: string): Promise<void> {
  const cleanId = normalizeCatalogId(id, 'lead');
  const path = `leads/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'leads', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Pull active cloud catalog and overlay onto runtime CELL_SPECS / BMS_MODELS / COMPONENT_SPECS.
 * Falls back silently to built-in static libraries when cloud catalog is empty or offline.
 */
export async function hydrateRuntimeCatalogFromCloud(): Promise<{
  cells: number;
  bms: number;
  components: number;
}> {
  const [cells, bms, components] = await Promise.all([
    listCatalogCells(false).catch(() => [] as CatalogCellRecord[]),
    listCatalogBms(false).catch(() => [] as CatalogBmsRecord[]),
    listCatalogComponents(false).catch(() => [] as CatalogComponentRecord[]),
  ]);

  if (cells.length > 0) {
    for (const row of cells) {
      if (row.spec && typeof row.spec === 'object' && row.spec.id) {
        (CELL_SPECS as Record<string, CellSpec>)[row.spec.id] = row.spec;
      }
    }
  }

  if (bms.length > 0) {
    const map = new Map<string, BmsModel>();
    for (const m of BMS_MODELS) map.set(m.id, m);
    for (const row of bms) {
      if (row.model && typeof row.model === 'object' && row.model.id) {
        map.set(row.model.id, row.model);
      }
    }
    BMS_MODELS.splice(0, BMS_MODELS.length, ...Array.from(map.values()));
  }

  if (components.length > 0) {
    for (const row of components) {
      const key = row.id as EnclosureComponentType;
      if (key in COMPONENT_SPECS && row.spec && typeof row.spec === 'object') {
        COMPONENT_SPECS[key] = { ...COMPONENT_SPECS[key], ...row.spec };
      }
    }
  }

  return { cells: cells.length, bms: bms.length, components: components.length };
}

/** One-click seed helpers (invoked only by explicit admin button click). */
export async function seedBuiltInCells(): Promise<number> {
  const entries = Object.values(CELL_SPECS);
  for (const spec of entries) {
    await saveCatalogCell({
      id: spec.id,
      name: spec.name,
      enabled: true,
      spec,
    });
  }
  return entries.length;
}

export async function seedBuiltInBms(): Promise<number> {
  const list = [...BMS_MODELS];
  for (const model of list) {
    await saveCatalogBms({
      id: model.id,
      label: `${model.brand} ${model.model}`,
      enabled: true,
      model,
    });
  }
  return list.length;
}

export async function seedBuiltInComponents(): Promise<number> {
  const entries = Object.values(COMPONENT_SPECS);
  for (const spec of entries) {
    await saveCatalogComponent({
      id: spec.type,
      name: spec.name,
      enabled: true,
      modelUrl: '',
      thumbnailUrl: '',
      spec,
    });
  }
  return entries.length;
}
