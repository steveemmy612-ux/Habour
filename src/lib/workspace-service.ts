import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildDemoDataset } from './demo-seed';
import type {
  AuditLog,
  Counterparty,
  CurrencyCode,
  Discrepancy,
  DisputeCase,
  ExchangeRate,
  FinancialRecord,
  NotificationItem,
  Organisation,
  OrgMember,
  Shipment,
  TaskItem,
  TradeDocument,
  UserProfile,
  UserRole,
  VerificationResult,
} from '../types/harbourstone';

export interface WorkspaceSnapshot {
  org: Organisation;
  members: OrgMember[];
  shipments: Shipment[];
  documents: TradeDocument[];
  financialRecords: FinancialRecord[];
  exchangeRates: ExchangeRate[];
  verificationResults: VerificationResult[];
  discrepancies: Discrepancy[];
  disputes: DisputeCase[];
  counterparties: Counterparty[];
  tasks: TaskItem[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
}

export function cleanId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const now = new Date().toISOString();
    const profile: UserProfile = {
      uid,
      email,
      displayName: displayName || email.split('@')[0] || 'HarbourStone User',
      activeOrgId: '',
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listUserOrganisations(uid: string, activeOrgId?: string): Promise<Organisation[]> {
  try {
    const results: Organisation[] = [];
    const orgsRef = collection(db, 'orgs');
    const q = query(orgsRef, where('ownerUid', '==', uid), limit(25));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      results.push(d.data() as Organisation);
    }
    if (activeOrgId && !results.some((o) => o.id === activeOrgId)) {
      try {
        const activeSnap = await getDoc(doc(db, 'orgs', activeOrgId));
        if (activeSnap.exists()) {
          results.push(activeSnap.data() as Organisation);
        }
      } catch {
        // Ignore inaccessible org reference
      }
    }
    return results.sort((a, b) => (a.isDemo === b.isDemo ? b.createdAt.localeCompare(a.createdAt) : a.isDemo ? 1 : -1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orgs');
  }
}

export async function setActiveOrg(uid: string, orgId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeOrgId: orgId,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createLiveOrganisation(
  ownerUid: string,
  ownerEmail: string,
  ownerName: string,
  input: {
    name: string;
    country: string;
    businessType: string;
    baseCurrency: CurrencyCode;
    supportedCurrencies: CurrencyCode[];
  }
): Promise<Organisation> {
  const orgId = cleanId('org');
  const now = new Date().toISOString();
  const org: Organisation = {
    id: orgId,
    name: input.name.trim(),
    country: input.country.trim(),
    businessType: input.businessType.trim(),
    baseCurrency: input.baseCurrency,
    supportedCurrencies: Array.from(new Set([input.baseCurrency, ...input.supportedCurrencies])),
    isDemo: false,
    ownerUid,
    createdAt: now,
    updatedAt: now,
  };
  const member: OrgMember = {
    uid: ownerUid,
    email: ownerEmail,
    displayName: ownerName,
    role: 'business_owner',
    status: 'active',
    orgId,
    createdAt: now,
    updatedAt: now,
  };
  const audit: AuditLog = {
    id: cleanId('aud'),
    orgId,
    actorUid: ownerUid,
    actorEmail: ownerEmail,
    action: 'ORG_CREATED',
    entityType: 'organisation',
    entityId: orgId,
    summary: `Created live workspace "${org.name}" with base currency ${org.baseCurrency}.`,
    createdAt: now,
  };

  let orgCreated = false;
  try {
    // Commit parent org first so subcollection security rules can verify ownership reliably
    await setDoc(doc(db, 'orgs', orgId), org);
    orgCreated = true;

    const batch = writeBatch(db);
    batch.set(doc(db, 'orgs', orgId, 'members', ownerUid), member);
    batch.set(doc(db, 'orgs', orgId, 'auditLogs', audit.id), audit);
    await batch.commit();

    // Update activeOrgId safely (create full profile if missing)
    const userRef = doc(db, 'users', ownerUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, { activeOrgId: orgId, updatedAt: now });
    } else {
      await setDoc(userRef, {
        uid: ownerUid,
        email: ownerEmail,
        displayName: ownerName || ownerEmail.split('@')[0] || 'HarbourStone User',
        activeOrgId: orgId,
        createdAt: now,
        updatedAt: now,
      });
    }
    return org;
  } catch (err) {
    if (orgCreated) {
      await deleteDoc(doc(db, 'orgs', orgId)).catch(() => {});
    }
    handleFirestoreError(err, OperationType.WRITE, `orgs/${orgId}`);
  }
}

export async function provisionDemoOrganisation(
  ownerUid: string,
  ownerEmail: string,
  ownerName: string
): Promise<Organisation> {
  const orgId = `demo_${ownerUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
  const seed = buildDemoDataset(orgId, ownerUid, ownerEmail);
  const now = new Date().toISOString();
  const member: OrgMember = {
    uid: ownerUid,
    email: ownerEmail,
    displayName: ownerName,
    role: 'business_owner',
    status: 'active',
    orgId,
    createdAt: now,
    updatedAt: now,
  };

  try {
    // Commit parent org first so Master Gate exists for member & subcollection rules
    await setDoc(doc(db, 'orgs', orgId), seed.org);
    await setDoc(doc(db, 'orgs', orgId, 'members', ownerUid), member);

    // Write demo dataset in chunks well below Firestore 500-op batch limit
    const ops: Array<{ col: string; id: string; data: unknown }> = [];
    for (const c of seed.counterparties) ops.push({ col: 'counterparties', id: c.id, data: c });
    for (const r of seed.exchangeRates) ops.push({ col: 'exchangeRates', id: r.id, data: r });
    for (const s of seed.shipments) ops.push({ col: 'shipments', id: s.id, data: s });
    for (const d of seed.documents) ops.push({ col: 'documents', id: d.id, data: d });
    for (const f of seed.financialRecords) ops.push({ col: 'financialRecords', id: f.id, data: f });
    for (const v of seed.verificationResults) ops.push({ col: 'verificationResults', id: v.id, data: v });
    for (const x of seed.discrepancies) ops.push({ col: 'discrepancies', id: x.id, data: x });
    for (const dsp of seed.disputes) ops.push({ col: 'disputes', id: dsp.id, data: dsp });
    for (const t of seed.tasks) ops.push({ col: 'tasks', id: t.id, data: t });
    for (const n of seed.notifications) ops.push({ col: 'notifications', id: n.id, data: n });
    for (const a of seed.auditLogs) ops.push({ col: 'auditLogs', id: a.id, data: a });

    const chunkSize = 120;
    for (let i = 0; i < ops.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + chunkSize)) {
        batch.set(doc(db, 'orgs', orgId, op.col, op.id), op.data);
      }
      await batch.commit();
    }

    await updateDoc(doc(db, 'users', ownerUid), {
      activeOrgId: orgId,
      updatedAt: now,
    });
    return seed.org;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orgs/${orgId}`);
  }
}

export async function deleteOrganisationData(orgId: string, uid: string): Promise<void> {
  const subcollections = [
    'shipments',
    'documents',
    'financialRecords',
    'verificationResults',
    'discrepancies',
    'disputes',
    'counterparties',
    'exchangeRates',
    'tasks',
    'notifications',
    'auditLogs',
    'members',
  ];
  try {
    for (const sub of subcollections) {
      const snap = await getDocs(query(collection(db, 'orgs', orgId, sub), limit(300)));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      if (!snap.empty) await batch.commit();
    }
    await deleteDoc(doc(db, 'orgs', orgId));
    await updateDoc(doc(db, 'users', uid), { activeOrgId: '', updatedAt: new Date().toISOString() });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orgs/${orgId}`);
  }
}

export async function loadWorkspaceSnapshot(orgId: string): Promise<WorkspaceSnapshot> {
  const fetchSub = async <T>(sub: string, maxDocs = 200): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, 'orgs', orgId, sub), limit(maxDocs)));
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `orgs/${orgId}/${sub}`);
    }
  };

  try {
    const orgSnap = await getDoc(doc(db, 'orgs', orgId));
    if (!orgSnap.exists()) {
      throw new Error('Workspace not found');
    }
    const org = orgSnap.data() as Organisation;
    const [
      members,
      shipments,
      documents,
      financialRecords,
      exchangeRates,
      verificationResults,
      discrepancies,
      disputes,
      counterparties,
      tasks,
      notifications,
      auditLogs,
    ] = await Promise.all([
      fetchSub<OrgMember>('members', 100),
      fetchSub<Shipment>('shipments', 200),
      fetchSub<TradeDocument>('documents', 250),
      fetchSub<FinancialRecord>('financialRecords', 300),
      fetchSub<ExchangeRate>('exchangeRates', 100),
      fetchSub<VerificationResult>('verificationResults', 400),
      fetchSub<Discrepancy>('discrepancies', 250),
      fetchSub<DisputeCase>('disputes', 200),
      fetchSub<Counterparty>('counterparties', 150),
      fetchSub<TaskItem>('tasks', 150),
      fetchSub<NotificationItem>('notifications', 100),
      fetchSub<AuditLog>('auditLogs', 150),
    ]);

    return {
      org,
      members,
      shipments: shipments.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      documents: documents.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      financialRecords: financialRecords.sort((a, b) => b.issueDate.localeCompare(a.issueDate)),
      exchangeRates: exchangeRates.sort((a, b) => b.rateDate.localeCompare(a.rateDate)),
      verificationResults,
      discrepancies: discrepancies.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      disputes: disputes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      counterparties: counterparties.sort((a, b) => a.name.localeCompare(b.name)),
      tasks: tasks.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      notifications: notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      auditLogs: auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `orgs/${orgId}`);
  }
}

export async function saveOrgEntity<T extends { id: string }>(
  orgId: string,
  subcollection: string,
  entity: T
): Promise<void> {
  const path = `orgs/${orgId}/${subcollection}/${entity.id}`;
  try {
    await setDoc(doc(db, 'orgs', orgId, subcollection, entity.id), entity);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteOrgEntity(
  orgId: string,
  subcollection: string,
  entityId: string
): Promise<void> {
  const path = `orgs/${orgId}/${subcollection}/${entityId}`;
  try {
    await deleteDoc(doc(db, 'orgs', orgId, subcollection, entityId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordAuditLog(
  orgId: string,
  actorUid: string,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<AuditLog> {
  const entry: AuditLog = {
    id: cleanId('aud'),
    orgId,
    actorUid,
    actorEmail,
    action,
    entityType,
    entityId,
    summary,
    createdAt: new Date().toISOString(),
  };
  await saveOrgEntity(orgId, 'auditLogs', entry);
  return entry;
}

export async function pushNotification(
  orgId: string,
  title: string,
  message: string,
  category: string,
  relatedSection: string,
  relatedId = ''
): Promise<NotificationItem> {
  const entry: NotificationItem = {
    id: cleanId('ntf'),
    orgId,
    title,
    message,
    category,
    isRead: false,
    relatedSection,
    relatedId,
    createdAt: new Date().toISOString(),
  };
  await saveOrgEntity(orgId, 'notifications', entry);
  return entry;
}

export async function inviteOrgMember(
  orgId: string,
  email: string,
  displayName: string,
  role: UserRole
): Promise<OrgMember> {
  const safeId = `inv_${email.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32)}`;
  const now = new Date().toISOString();
  const member: OrgMember = {
    uid: safeId,
    email: email.trim().toLowerCase(),
    displayName: displayName.trim() || email.split('@')[0],
    role,
    status: 'invited',
    orgId,
    createdAt: now,
    updatedAt: now,
  };
  const path = `orgs/${orgId}/members/${member.uid}`;
  try {
    await setDoc(doc(db, 'orgs', orgId, 'members', member.uid), member);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return member;
}
