import React, { Component, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  Ship,
  Wallet,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle, testFirestoreConnection } from './lib/firebase';
import { buildDemoDataset } from './lib/demo-seed';
import { runShipmentVerification } from './lib/verification-engine';
import { computeDashboardMetrics } from './lib/analytics-engine';
import {
  cleanId,
  createLiveOrganisation,
  deleteOrgEntity,
  deleteOrganisationData,
  getOrCreateUserProfile,
  inviteOrgMember,
  listUserOrganisations,
  loadWorkspaceSnapshot,
  provisionDemoOrganisation,
  pushNotification,
  recordAuditLog,
  saveOrgEntity,
  setActiveOrg,
  type WorkspaceSnapshot,
} from './lib/workspace-service';
import type {
  Counterparty,
  CurrencyCode,
  Discrepancy,
  DisputeCase,
  ExchangeRate,
  FinancialRecord,
  NavSection,
  Organisation,
  Shipment,
  TaskItem,
  TradeDocument,
  UserRole,
} from './types/harbourstone';
import { AuthOnboarding } from './components/AuthOnboarding';
import { DashboardView } from './components/views/DashboardView';
import { ShipmentsView } from './components/views/ShipmentsView';
import { DocumentsView } from './components/views/DocumentsView';
import { VerificationView } from './components/views/VerificationView';
import { DiscrepanciesView } from './components/views/DiscrepanciesView';
import { DisputesView } from './components/views/DisputesView';
import { EvidenceView } from './components/views/EvidenceView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { CounterpartiesView } from './components/views/CounterpartiesView';
import { SettingsView, TasksView } from './components/views/TasksSettingsView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'shipments', label: 'Shipments', icon: Ship },
  { id: 'documents', label: 'Documents', icon: FileSearch },
  { id: 'verification', label: 'Verification', icon: Scale },
  { id: 'additional_charges', label: 'Additional Charges', icon: Wallet },
  { id: 'discrepancies', label: 'Discrepancies', icon: AlertTriangle },
  { id: 'disputes', label: 'Disputes', icon: ShieldAlert },
  { id: 'evidence', label: 'Evidence Chain', icon: FolderOpen },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'counterparties', label: 'Counterparties', icon: Building2 },
  { id: 'tasks', label: 'Tasks & Audit', icon: CheckSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F8FA] p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center">
            <h1 className="text-lg font-semibold text-slate-900 font-display">Workspace Error</h1>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg cursor-pointer"
            >
              Reload HarbourStone
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function buildLocalPreviewSnapshot(): WorkspaceSnapshot {
  const seed = buildDemoDataset('preview_demo', 'preview_user', 'preview@harbourstone.example');
  return {
    org: seed.org,
    members: [
      {
        uid: 'preview_user',
        email: 'preview@harbourstone.example',
        displayName: 'Demo Trade Director',
        role: 'business_owner',
        status: 'active',
        orgId: 'preview_demo',
        createdAt: seed.org.createdAt,
        updatedAt: seed.org.updatedAt,
      },
    ],
    shipments: seed.shipments,
    documents: seed.documents,
    financialRecords: seed.financialRecords,
    exchangeRates: seed.exchangeRates,
    verificationResults: seed.verificationResults,
    discrepancies: seed.discrepancies,
    disputes: seed.disputes,
    counterparties: seed.counterparties,
    tasks: seed.tasks,
    notifications: seed.notifications,
    auditLogs: seed.auditLogs,
  };
}

export default function App() {
  return (
    <ErrorBoundary>
      <HarbourStoneShell />
    </ErrorBoundary>
  );
}

function HarbourStoneShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [setupLiveRequested, setSetupLiveRequested] = useState(false);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setError(null);
      if (fbUser) {
        setPreviewMode(false);
        setBusy(true);
        try {
          const profile = await getOrCreateUserProfile(
            fbUser.uid,
            fbUser.email || '',
            fbUser.displayName || ''
          );
          const userOrgs = await listUserOrganisations(fbUser.uid, profile.activeOrgId);
          setOrgs(userOrgs);
          const preferred =
            userOrgs.find((o) => o.id === profile.activeOrgId) ?? userOrgs[0] ?? null;
          if (preferred) {
            const snap = await loadWorkspaceSnapshot(preferred.id);
            setSnapshot(snap);
          } else {
            setSnapshot(null);
          }
        } catch (err) {
          console.error('Initialization failed:', err);
          setError('Unable to load your HarbourStone workspace. Please refresh or sign in again.');
        } finally {
          setBusy(false);
        }
      } else {
        setOrgs([]);
        setSnapshot(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async (orgId: string) => {
    const snap = await loadWorkspaceSnapshot(orgId);
    setSnapshot(snap);
    return snap;
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartDemoWorkspace = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const demoOrg = await provisionDemoOrganisation(
        user.uid,
        user.email || '',
        user.displayName || 'Workspace Owner'
      );
      const userOrgs = await listUserOrganisations(user.uid, demoOrg.id);
      setOrgs(userOrgs);
      await refreshWorkspace(demoOrg.id);
      setSetupLiveRequested(false);
      setSection('dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create demonstration workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLiveWorkspace = async (input: {
    name: string;
    country: string;
    businessType: string;
    baseCurrency: CurrencyCode;
    supportedCurrencies: CurrencyCode[];
  }) => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const liveOrg = await createLiveOrganisation(
        user.uid,
        user.email || '',
        user.displayName || 'Business Owner',
        input
      );
      const userOrgs = await listUserOrganisations(user.uid, liveOrg.id);
      setOrgs(userOrgs);
      await refreshWorkspace(liveOrg.id);
      setSetupLiveRequested(false);
      setSection('dashboard');
    } catch (err) {
      let friendly = 'Failed to create live workspace. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed?.error) friendly = `Could not save workspace: ${parsed.error}`;
        } catch {
          friendly = err.message;
        }
      }
      setError(friendly);
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchOrg = async (orgId: string) => {
    if (!user || !orgId) return;
    setBusy(true);
    try {
      await setActiveOrg(user.uid, orgId);
      await refreshWorkspace(orgId);
      setSelectedShipmentId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!user || !snapshot) return;
    setBusy(true);
    try {
      await deleteOrganisationData(snapshot.org.id, user.uid);
      const remaining = await listUserOrganisations(user.uid);
      setOrgs(remaining);
      if (remaining[0]) {
        await refreshWorkspace(remaining[0].id);
      } else {
        setSnapshot(null);
      }
    } finally {
      setBusy(false);
    }
  };

  // Workspace mutation helpers (persisted to Firestore when authenticated)
  const canEdit = Boolean(snapshot && !previewMode);
  const canAdmin = Boolean(snapshot && !previewMode);
  const actorUid = user?.uid || 'preview_user';
  const actorEmail = user?.email || 'preview@harbourstone.example';

  const handleSaveShipment = async (shipment: Shipment, isNew: boolean) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'shipments', shipment);
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      isNew ? 'SHIPMENT_CREATED' : 'SHIPMENT_UPDATED',
      'shipment',
      shipment.id,
      `${isNew ? 'Created' : 'Updated'} shipment ${shipment.referenceNumber} (${shipment.supplierName}).`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleDeleteShipment = async (shipmentId: string) => {
    if (!snapshot || previewMode) return;
    await deleteOrgEntity(snapshot.org.id, 'shipments', shipmentId);
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      'SHIPMENT_DELETED',
      'shipment',
      shipmentId,
      `Deleted shipment record ${shipmentId}.`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleSaveDocument = async (tradeDoc: TradeDocument, linkedRecord?: FinancialRecord) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'documents', tradeDoc);
    if (linkedRecord) {
      await saveOrgEntity(snapshot.org.id, 'financialRecords', linkedRecord);
    }
    await pushNotification(
      snapshot.org.id,
      `Document processed: ${tradeDoc.fileName}`,
      `Approved as ${tradeDoc.category} (${tradeDoc.referenceNumber || 'no ref'}).`,
      'document',
      'documents',
      tradeDoc.id
    );
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      'DOCUMENT_APPROVED',
      'document',
      tradeDoc.id,
      `Reviewed and approved ${tradeDoc.fileName} (${tradeDoc.category}).`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!snapshot || previewMode) return;
    await deleteOrgEntity(snapshot.org.id, 'documents', docId);
    await refreshWorkspace(snapshot.org.id);
  };

  const handleRunVerification = async (shipmentId: string) => {
    if (!snapshot || previewMode) return;
    const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
    if (!shipment) return;
    const bundle = runShipmentVerification(
      shipment,
      snapshot.financialRecords,
      snapshot.documents,
      snapshot.org.id
    );
    const now = new Date().toISOString();

    for (const r of bundle.results) {
      await saveOrgEntity(snapshot.org.id, 'verificationResults', r);
    }
    for (const d of bundle.discrepancies) {
      const existing = snapshot.discrepancies.find((x) => x.id === d.id);
      if (!existing) {
        await saveOrgEntity(snapshot.org.id, 'discrepancies', {
          ...d,
          assignedReviewer: actorEmail,
          createdBy: actorUid,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    await saveOrgEntity(snapshot.org.id, 'shipments', {
      ...shipment,
      verificationStatus: bundle.overallStatus,
      updatedAt: now,
    });
    await pushNotification(
      snapshot.org.id,
      `Verification completed for ${shipment.referenceNumber}`,
      `Outcome: ${bundle.overallStatus} (${bundle.discrepancies.length} discrepancy item(s)).`,
      'verification',
      'verification',
      shipment.id
    );
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      'VERIFICATION_EXECUTED',
      'shipment',
      shipment.id,
      `Ran deterministic verification on ${shipment.referenceNumber}: ${bundle.overallStatus}.`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleRunAllVerifications = async () => {
    if (!snapshot || previewMode) return;
    for (const s of snapshot.shipments) {
      await handleRunVerification(s.id);
    }
  };

  const handleUpdateDiscrepancy = async (disc: Discrepancy) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'discrepancies', disc);
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      'DISCREPANCY_UPDATED',
      'discrepancy',
      disc.id,
      `Updated ${disc.shipmentRef} discrepancy status to ${disc.resolutionStatus}.`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleEscalateToDispute = async (disc: Discrepancy) => {
    if (!snapshot || previewMode) return;
    const now = new Date().toISOString();
    const shipment = snapshot.shipments.find((s) => s.id === disc.shipmentId);
    const dispute: DisputeCase = {
      id: cleanId('dsp'),
      orgId: snapshot.org.id,
      discrepancyId: disc.id,
      shipmentId: disc.shipmentId,
      shipmentRef: disc.shipmentRef,
      invoiceRef: disc.invoiceRef,
      counterpartyName: shipment?.freightForwarder || shipment?.supplierName || 'Counterparty',
      disputedAmount: disc.difference.startsWith('-') ? disc.difference.slice(1) : disc.difference,
      recoveryAmount: '0.00',
      currency: disc.currency,
      reason: disc.description,
      contractTerms: '',
      evidenceSummary: disc.evidenceRefs.map((e) => e.documentName).join('; '),
      draftLetter: '',
      status: 'Draft',
      submissionDate: '',
      responseDeadline: '',
      counterpartyResponse: '',
      resolutionNotes: '',
      internalNotes: disc.notes,
      evidenceRefs: disc.evidenceRefs,
      approvedByHuman: false,
      isDemo: snapshot.org.isDemo,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
    };
    await saveOrgEntity(snapshot.org.id, 'disputes', dispute);
    await saveOrgEntity(snapshot.org.id, 'discrepancies', {
      ...disc,
      resolutionStatus: 'Escalated to Dispute',
      updatedAt: now,
    });
    await pushNotification(
      snapshot.org.id,
      `Draft dispute created for ${disc.shipmentRef}`,
      `Review and approve draft before submitting to ${dispute.counterpartyName}.`,
      'dispute',
      'disputes',
      dispute.id
    );
    await refreshWorkspace(snapshot.org.id);
    setSection('disputes');
  };

  const handleSaveDispute = async (dispute: DisputeCase, isNew: boolean) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'disputes', dispute);
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      isNew ? 'DISPUTE_CREATED' : 'DISPUTE_UPDATED',
      'dispute',
      dispute.id,
      `${isNew ? 'Opened' : 'Updated'} dispute ${dispute.id} (${dispute.status}).`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleSaveCounterparty = async (cp: Counterparty) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'counterparties', cp);
    await refreshWorkspace(snapshot.org.id);
  };

  const handleDeleteCounterparty = async (id: string) => {
    if (!snapshot || previewMode) return;
    await deleteOrgEntity(snapshot.org.id, 'counterparties', id);
    await refreshWorkspace(snapshot.org.id);
  };

  const handleSaveTask = async (task: TaskItem) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'tasks', task);
    await refreshWorkspace(snapshot.org.id);
  };

  const handleMarkNotificationRead = async (id: string) => {
    if (!snapshot || previewMode) return;
    const item = snapshot.notifications.find((n) => n.id === id);
    if (!item) return;
    await saveOrgEntity(snapshot.org.id, 'notifications', { ...item, isRead: true });
    await refreshWorkspace(snapshot.org.id);
  };

  const handleAddExchangeRate = async (rate: ExchangeRate) => {
    if (!snapshot || previewMode) return;
    await saveOrgEntity(snapshot.org.id, 'exchangeRates', rate);
    await recordAuditLog(
      snapshot.org.id,
      actorUid,
      actorEmail,
      'FX_RATE_RECORDED',
      'exchange_rate',
      rate.id,
      `Recorded FX rate 1 ${rate.baseCurrency} = ${rate.rate} ${rate.quoteCurrency} (${rate.source}, ${rate.rateDate}).`
    );
    await refreshWorkspace(snapshot.org.id);
  };

  const handleInviteMember = async (email: string, name: string, role: UserRole) => {
    if (!snapshot || previewMode) return;
    await inviteOrgMember(snapshot.org.id, email, name, role);
    await refreshWorkspace(snapshot.org.id);
  };

  const metrics = useMemo(() => {
    return snapshot ? computeDashboardMetrics(snapshot) : null;
  }, [snapshot]);

  const unreadCount = snapshot?.notifications.filter((n) => !n.isRead).length ?? 0;

  // Global search results dropdown
  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !snapshot) return [];
    const items: Array<{ label: string; meta: string; section: NavSection; shipmentId?: string }> = [];
    for (const s of snapshot.shipments) {
      if (s.referenceNumber.toLowerCase().includes(q) || s.supplierName.toLowerCase().includes(q) || s.billOfLading.toLowerCase().includes(q)) {
        items.push({ label: s.referenceNumber, meta: `Shipment · ${s.supplierName}`, section: 'shipments', shipmentId: s.id });
      }
    }
    for (const d of snapshot.documents) {
      if (d.fileName.toLowerCase().includes(q) || d.referenceNumber.toLowerCase().includes(q)) {
        items.push({ label: d.fileName, meta: `Document · ${d.category}`, section: 'documents' });
      }
    }
    for (const dsp of snapshot.disputes) {
      if (dsp.counterpartyName.toLowerCase().includes(q) || dsp.invoiceRef.toLowerCase().includes(q)) {
        items.push({ label: dsp.counterpartyName, meta: `Dispute · ${dsp.invoiceRef}`, section: 'disputes' });
      }
    }
    return items.slice(0, 6);
  }, [globalSearch, snapshot]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FA]">
        <p className="text-sm font-medium text-slate-600 font-display">Loading HarbourStone...</p>
      </div>
    );
  }

  if (!user && !previewMode) {
    return (
      <AuthOnboarding
        mode="unauthenticated"
        busy={busy}
        error={error}
        onGoogleSignIn={handleGoogleSignIn}
        onPreviewDemo={() => {
          setPreviewMode(true);
          setSnapshot(buildLocalPreviewSnapshot());
        }}
        onStartDemoWorkspace={handleStartDemoWorkspace}
        onCreateLiveWorkspace={handleCreateLiveWorkspace}
      />
    );
  }

  if ((user && !snapshot) || setupLiveRequested) {
    return (
      <AuthOnboarding
        mode="setup_org"
        userEmail={user?.email || undefined}
        busy={busy}
        error={error}
        initialShowLiveForm={setupLiveRequested}
        onCancel={snapshot ? () => {
          setError(null);
          setSetupLiveRequested(false);
        } : undefined}
        onGoogleSignIn={handleGoogleSignIn}
        onPreviewDemo={() => setPreviewMode(true)}
        onStartDemoWorkspace={handleStartDemoWorkspace}
        onCreateLiveWorkspace={handleCreateLiveWorkspace}
      />
    );
  }

  if (!snapshot || !metrics) return null;

  return (
    <div className="min-h-screen bg-[#F6F8FA] flex">
      {/* Desktop Collapsible Maritime Navy Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-[#0B192C] text-slate-200 border-r border-[#1E2F45] transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-[70px]' : 'w-[248px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#1E2F45]">
          {!sidebarCollapsed && (
            <span className="text-base font-bold tracking-tight text-white font-display whitespace-nowrap">
              HarbourStone
            </span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-[#132842] cursor-pointer"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 py-3 px-2.5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-[#132842]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#1E2F45]">
          {!sidebarCollapsed && orgs.length > 0 && (
            <select
              value={snapshot.org.id}
              onChange={(e) => handleSwitchOrg(e.target.value)}
              className="w-full mb-2 px-2.5 py-1.5 text-[11px] bg-[#132842] text-white border border-[#1E3A5F] rounded-md"
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.isDemo ? '[DEMO] ' : ''}{o.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              if (previewMode) {
                setPreviewMode(false);
                setSnapshot(null);
              } else {
                logOut();
              }
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-[#132842] rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{previewMode ? 'Exit Demo' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 bg-[#0B192C] text-slate-200 flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#1E2F45]">
              <span className="text-base font-bold text-white font-display">HarbourStone</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 px-2.5 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      section === item.id ? 'bg-[#0F766E] text-white' : 'text-slate-300 hover:bg-[#132842]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative max-w-md w-full hidden sm:block">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search shipments, B/L, invoices, disputes..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#F6F8FA] border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40">
                  {searchResults.map((res, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (res.shipmentId) setSelectedShipmentId(res.shipmentId);
                        setSection(res.section);
                        setGlobalSearch('');
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <p className="text-xs font-medium text-slate-900 truncate">{res.label}</p>
                      <p className="text-[11px] text-slate-500">{res.meta}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {snapshot.org.isDemo && (
              <span className="text-[11px] font-semibold text-amber-800 whitespace-nowrap shrink-0">
                DEMO DATA
              </span>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 text-[10px] font-mono font-bold text-red-700 leading-none">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        setSection('tasks');
                      }}
                      className="text-[11px] text-[#0F766E] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {snapshot.notifications.slice(0, 5).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (n.relatedSection) setSection(n.relatedSection as NavSection);
                        }}
                        className="w-full text-left p-2 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <p className={`text-xs ${n.isRead ? 'text-slate-600' : 'text-slate-900 font-semibold'}`}>
                          {n.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {previewMode ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In to Save
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
                <span className="text-xs font-medium text-slate-700 whitespace-nowrap max-w-[160px] truncate">
                  {user?.displayName || user?.email}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Unmistakable Demo Data Strip when viewing sample records */}
        {snapshot.org.isDemo && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              <strong>DEMO DATA:</strong> Viewing illustrative sample shipments and invoices strictly isolated from live business finances.
            </span>
            <button
              type="button"
              onClick={() => {
                if (previewMode) {
                  handleGoogleSignIn();
                } else {
                  setSetupLiveRequested(true);
                }
              }}
              className="font-semibold underline whitespace-nowrap cursor-pointer"
            >
              {previewMode ? 'Sign in to create live workspace' : 'Switch to live business setup'}
            </button>
          </div>
        )}

        <main className="flex-1 px-4 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              data={snapshot}
              metrics={metrics}
              onNavigate={setSection}
              onSelectShipment={setSelectedShipmentId}
            />
          )}
          {section === 'shipments' && (
            <ShipmentsView
              data={snapshot}
              selectedShipmentId={selectedShipmentId}
              onSelectShipment={setSelectedShipmentId}
              onSaveShipment={handleSaveShipment}
              onDeleteShipment={handleDeleteShipment}
              onRunVerification={handleRunVerification}
              canEdit={canEdit}
              actorUid={actorUid}
            />
          )}
          {section === 'documents' && (
            <DocumentsView
              data={snapshot}
              canEdit={canEdit}
              actorUid={actorUid}
              onSaveDocument={handleSaveDocument}
              onDeleteDocument={handleDeleteDocument}
            />
          )}
          {section === 'verification' && (
            <VerificationView
              data={snapshot}
              mode="engine"
              canEdit={canEdit}
              onRunAllVerifications={handleRunAllVerifications}
              onRunVerification={handleRunVerification}
            />
          )}
          {section === 'additional_charges' && (
            <VerificationView
              data={snapshot}
              mode="additional_charges"
              canEdit={canEdit}
              onRunAllVerifications={handleRunAllVerifications}
              onRunVerification={handleRunVerification}
            />
          )}
          {section === 'discrepancies' && (
            <DiscrepanciesView
              data={snapshot}
              canEdit={canEdit}
              onUpdateDiscrepancy={handleUpdateDiscrepancy}
              onEscalateToDispute={handleEscalateToDispute}
            />
          )}
          {section === 'disputes' && (
            <DisputesView
              data={snapshot}
              canEdit={canEdit}
              actorUid={actorUid}
              onSaveDispute={handleSaveDispute}
            />
          )}
          {section === 'evidence' && <EvidenceView data={snapshot} />}
          {section === 'analytics' && <AnalyticsView data={snapshot} />}
          {section === 'counterparties' && (
            <CounterpartiesView
              data={snapshot}
              canEdit={canEdit}
              actorUid={actorUid}
              onSaveCounterparty={handleSaveCounterparty}
              onDeleteCounterparty={handleDeleteCounterparty}
            />
          )}
          {section === 'tasks' && (
            <TasksView
              data={snapshot}
              canEdit={canEdit}
              actorUid={actorUid}
              actorEmail={actorEmail}
              onSaveTask={handleSaveTask}
              onMarkNotificationRead={handleMarkNotificationRead}
            />
          )}
          {section === 'settings' && (
            <SettingsView
              data={snapshot}
              canAdmin={canAdmin}
              actorUid={actorUid}
              onAddExchangeRate={handleAddExchangeRate}
              onInviteMember={handleInviteMember}
              onCreateCleanLiveWorkspace={() => {
                if (previewMode) {
                  handleGoogleSignIn();
                } else {
                  setSetupLiveRequested(true);
                }
              }}
              onDeleteWorkspace={handleDeleteWorkspace}
            />
          )}
        </main>
      </div>
    </div>
  );
}
