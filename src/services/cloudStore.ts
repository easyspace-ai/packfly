import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Inquiry, SavedPackProject } from '../types/pack';
import { sanitizePriceOverrides, type PriceOverrides } from '../data/prices';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  company?: string;
  plan: 'free' | 'pro' | 'enterprise';
}

export interface LeadPayload {
  name: string;
  company: string;
  contact: string;
  planInterest: 'free' | 'pro' | 'enterprise' | 'demo';
  message: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_INQUIRY_STATUSES = new Set(['pending', 'planned', 'quoted', 'confirmed', 'lost']);

function safeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

/** Recursively strip undefined values (Firestore rejects undefined in native maps). */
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

export async function ensureUserProfile(user: User): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName?.trim() || user.email?.split('@')[0] || 'PackFly 用户').slice(0, 100);
  const email = (user.email?.trim() || '').slice(0, 200);
  const photoURL = user.photoURL?.trim()?.slice(0, 500) || undefined;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const patch: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) patch.photoURL = photoURL;
      await updateDoc(ref, patch);
      return {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        company: typeof data.company === 'string' ? data.company : undefined,
        plan: data.plan === 'pro' || data.plan === 'enterprise' ? data.plan : 'free',
      };
    }

    const createPayload: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      email,
      plan: 'free',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) createPayload.photoURL = photoURL;
    await setDoc(ref, createPayload);
    return { uid: user.uid, displayName, email, photoURL, plan: 'free' };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listCloudProjects(uid: string): Promise<SavedPackProject[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      const updatedMs =
        raw.updatedAt && typeof raw.updatedAt.toMillis === 'function'
          ? raw.updatedAt.toMillis()
          : Date.now();
      return {
        id: String(raw.id || d.id),
        name: String(raw.name || '未命名方案'),
        summary: String(raw.summary || ''),
        updatedAt: updatedMs,
        snapshot: raw.snapshot,
      } as SavedPackProject;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudProject(uid: string, project: SavedPackProject): Promise<void> {
  const id = safeDocId(project.id, 'proj');
  const path = `users/${uid}/projects/${id}`;
  const ref = doc(db, 'users', uid, 'projects', id);
  const name = (project.name.trim() || '未命名方案').slice(0, 120);
  const summary = (project.summary || '').slice(0, 200);
  const cleanSnapshot = stripUndefined(project.snapshot) as unknown as Record<string, unknown>;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name,
        summary,
        snapshot: cleanSnapshot,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId: uid,
        name,
        summary,
        snapshot: cleanSnapshot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const id = safeDocId(projectId, 'proj');
  const path = `users/${uid}/projects/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCloudInquiries(uid: string): Promise<Inquiry[]> {
  const path = `users/${uid}/inquiries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'inquiries'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data().data as Inquiry).filter(Boolean);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudInquiry(uid: string, inquiry: Inquiry): Promise<void> {
  const id = safeDocId(inquiry.id, 'inq');
  const path = `users/${uid}/inquiries/${id}`;
  const ref = doc(db, 'users', uid, 'inquiries', id);
  const rawStatus = inquiry.status;
  const status = VALID_INQUIRY_STATUSES.has(rawStatus) ? rawStatus : 'pending';
  const title = String(inquiry.customerName || inquiry.id || '未命名询盘').slice(0, 200);
  const cleanData = stripUndefined(inquiry) as unknown as Record<string, unknown>;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title,
        status,
        data: cleanData,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId: uid,
        title,
        status,
        data: cleanData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudPriceOverrides(uid: string): Promise<PriceOverrides | null> {
  const path = `users/${uid}/settings/prices`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'prices'));
    if (!snap.exists()) return null;
    return sanitizePriceOverrides(snap.data().overrides);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudPriceOverrides(uid: string, overrides: PriceOverrides): Promise<void> {
  const path = `users/${uid}/settings/prices`;
  const ref = doc(db, 'users', uid, 'settings', 'prices');
  const cleanOverrides = stripUndefined(sanitizePriceOverrides(overrides)) as Record<string, unknown>;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        overrides: cleanOverrides,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        overrides: cleanOverrides,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitLead(payload: LeadPayload): Promise<string> {
  const leadId = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `leads/${leadId}`;
  try {
    await setDoc(doc(db, 'leads', leadId), {
      name: payload.name.trim().slice(0, 80),
      company: payload.company.trim().slice(0, 120),
      contact: payload.contact.trim().slice(0, 120),
      planInterest: payload.planInterest,
      message: payload.message.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    return leadId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
