import { initializeAdmin } from '@/firebase/admin';
import { isModuleUnlocked } from '@/lib/module-entitlement';

/**
 * Multi-branch (approach A): a branch is a normal businesses/{id} doc with
 * parentBusinessId = root id and isBranch = true. Branches never nest.
 * Server-only; the rules block browser writes of these fields.
 */

/** Billing fields a branch copies from its root, so every page unlocks exactly what the root pays for. */
export const BRANCH_MIRROR_KEYS = ['activeAddonIds', 'status', 'trialStartDate', 'trialEndDate', 'planTier'] as const;

type BizData = Record<string, unknown> & { id: string };

export function rootOf(biz: BizData): string {
  return typeof biz.parentBusinessId === 'string' && biz.parentBusinessId ? biz.parentBusinessId : biz.id;
}

export function canUseBranches(root: Record<string, unknown>): boolean {
  const ids = Array.isArray(root.activeAddonIds) ? (root.activeAddonIds as string[]) : [];
  return isModuleUnlocked(ids, root.status as string | undefined, { suiteId: 'suite_enterprise' });
}

/** The branch update that copies the root's billing fields; a field the root lacks is removed with `remove`. */
export function mirrorPatch(root: Record<string, unknown>, remove: unknown): Record<string, unknown> {
  return Object.fromEntries(BRANCH_MIRROR_KEYS.map((k) => [k, k in root && root[k] !== undefined ? root[k] : remove]));
}

/** The root followed by its branches. */
export async function listFamily(rootId: string): Promise<BizData[]> {
  const { db } = initializeAdmin();
  const [rootSnap, branches] = await Promise.all([
    db.doc(`businesses/${rootId}`).get(),
    db.collection('businesses').where('parentBusinessId', '==', rootId).get(),
  ]);
  if (!rootSnap.exists) return [];
  return [{ id: rootSnap.id, ...rootSnap.data() }, ...branches.docs.map((d) => ({ id: d.id, ...d.data() }))];
}

/** Copies the root's billing fields to every branch. Safe to call for a business with no branches. */
export async function mirrorToBranches(rootId: string): Promise<number> {
  const { db, admin } = initializeAdmin();
  const [root, ...branches] = await listFamily(rootId);
  if (!root || branches.length === 0) return 0;
  const patch = { ...mirrorPatch(root, admin.firestore.FieldValue.delete()), updatedAt: new Date().toISOString() };
  // shortcut: one batch (500 writes) covers maxBranches; chunk it if the limit ever goes past 500.
  const batch = db.batch();
  for (const b of branches) batch.update(db.doc(`businesses/${b.id}`), patch);
  await batch.commit();
  return branches.length;
}
