import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import {
  ROLE_LABELS,
  type CurrencyCode,
  type ExchangeRate,
  type TaskItem,
  type UserRole,
} from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { cleanId } from '../../lib/workspace-service';
import { downloadSourceArchive } from '../../lib/download-source';
import { ConfirmDialog, PageHeader } from '../ui/StatusText';

interface TasksViewProps {
  data: WorkspaceSnapshot;
  canEdit: boolean;
  actorUid: string;
  actorEmail: string;
  onSaveTask: (task: TaskItem) => Promise<void>;
  onMarkNotificationRead: (id: string) => Promise<void>;
}

export function TasksView({
  data,
  canEdit,
  actorUid,
  actorEmail,
  onSaveTask,
  onMarkNotificationRead,
}: TasksViewProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskItem['priority']>('Medium');
  const [dueDate, setDueDate] = useState('');

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSaveTask({
      id: cleanId('tsk'),
      orgId: data.org.id,
      title: title.trim(),
      priority,
      status: 'Open',
      dueDate,
      assignedTo: actorEmail,
      relatedEntityType: 'workspace',
      relatedEntityId: data.org.id,
      isDemo: data.org.isDemo,
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
    });
    setTitle('');
    setDueDate('');
  };

  return (
    <div>
      <PageHeader
        title="Tasks & Notifications"
        subtitle="Manage reviewer assignments, verification follow-ups, notifications, and the immutable audit trail."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">Action Tasks</h2>
            {canEdit && (
              <form onSubmit={handleAddTask} className="flex flex-wrap gap-2 mb-4 pb-4 border-b border-slate-100">
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Add verification or dispute follow-up task..."
                  className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskItem['priority'])}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
            )}
            <div className="divide-y divide-slate-100">
              {data.tasks.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No tasks created yet.</p>
              ) : (
                data.tasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <p className={`font-medium ${t.status === 'Completed' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {t.title}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {t.priority} priority · {t.status}
                        {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                      </p>
                    </div>
                    {canEdit && t.status !== 'Completed' && (
                      <button
                        type="button"
                        onClick={() => onSaveTask({ ...t, status: 'Completed' })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md cursor-pointer shrink-0"
                      >
                        <Check className="w-3 h-3" /> Complete
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">
              Immutable Audit History ({data.auditLogs.length})
            </h2>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {data.auditLogs.map((a) => (
                <div key={a.id} className="py-2.5 text-xs">
                  <p className="text-slate-800">{a.summary}</p>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {a.action} · {a.actorEmail} · {a.createdAt.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 h-fit">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">
            Notifications ({data.notifications.filter((n) => !n.isRead).length} unread)
          </h2>
          <div className="divide-y divide-slate-100">
            {data.notifications.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No notifications yet.</p>
            ) : (
              data.notifications.map((n) => (
                <div key={n.id} className="py-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`${n.isRead ? 'text-slate-600' : 'text-slate-900 font-semibold'}`}>{n.title}</p>
                    {!n.isRead && canEdit && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationRead(n.id)}
                        className="text-[11px] text-[#0F766E] hover:underline shrink-0 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-slate-500 mt-0.5 leading-relaxed">{n.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SettingsViewProps {
  data: WorkspaceSnapshot;
  canAdmin: boolean;
  actorUid: string;
  onAddExchangeRate: (rate: ExchangeRate) => Promise<void>;
  onInviteMember: (email: string, name: string, role: UserRole) => Promise<void>;
  onCreateCleanLiveWorkspace: () => void;
  onDeleteWorkspace: () => Promise<void>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'NGN', 'EUR', 'GBP', 'CNY', 'AED', 'CAD', 'ZAR'];

export function SettingsView({
  data,
  canAdmin,
  actorUid,
  onAddExchangeRate,
  onInviteMember,
  onCreateCleanLiveWorkspace,
  onDeleteWorkspace,
}: SettingsViewProps) {
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('EUR');
  const [quoteCurrency, setQuoteCurrency] = useState<CurrencyCode>(data.org.baseCurrency);
  const [rateValue, setRateValue] = useState('');
  const [rateDate, setRateDate] = useState(new Date().toISOString().slice(0, 10));
  const [source, setSource] = useState('');

  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('verification_analyst');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateValue || !source.trim()) return;
    await onAddExchangeRate({
      id: cleanId('fx'),
      orgId: data.org.id,
      baseCurrency,
      quoteCurrency,
      rate: rateValue.trim(),
      rateDate,
      source: source.trim(),
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
    });
    setRateValue('');
    setSource('');
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invEmail.trim()) return;
    await onInviteMember(invEmail.trim(), invName.trim(), invRole);
    setInvEmail('');
    setInvName('');
  };

  return (
    <div>
      <PageHeader
        title="Workspace Settings, FX Rates & Access"
        subtitle={`${data.org.name} · Base currency ${data.org.baseCurrency} · ${data.org.isDemo ? 'Isolated Demonstration Workspace' : 'Live Business Workspace'}`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Auditable FX Rates */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-1">Recorded Exchange Rates</h2>
          <p className="text-xs text-slate-500 mb-4">
            HarbourStone preserves rate dates and sources and never invents missing exchange rates.
          </p>
          {canAdmin && (
            <form onSubmit={handleSaveRate} className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4 pb-4 border-b border-slate-100 text-xs">
              <select value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)} className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                {CURRENCIES.map((c) => <option key={c} value={c}>From {c}</option>)}
              </select>
              <select value={quoteCurrency} onChange={(e) => setQuoteCurrency(e.target.value as CurrencyCode)} className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                {CURRENCIES.map((c) => <option key={c} value={c}>To {c}</option>)}
              </select>
              <input required value={rateValue} onChange={(e) => setRateValue(e.target.value)} placeholder="Rate (e.g. 1.0850)" className="px-2.5 py-2 font-mono border border-slate-300 rounded-lg" />
              <input type="date" value={rateDate} onChange={(e) => setRateDate(e.target.value)} className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input required value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source (e.g. ECB)" className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <button type="submit" className="px-3 py-2 font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer">
                Record Rate
              </button>
            </form>
          )}
          <div className="divide-y divide-slate-100 text-xs">
            {data.exchangeRates.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">No exchange rates recorded.</p>
            ) : (
              data.exchangeRates.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-slate-900">
                      1 {r.baseCurrency} = {r.rate} {r.quoteCurrency}
                    </span>
                    <p className="text-[11px] text-slate-500">{r.source}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{r.rateDate}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Team & RBAC */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-1">Team & Role Permissions</h2>
          <p className="text-xs text-slate-500 mb-4">Multi-role access scoped strictly to this organisation.</p>
          {canAdmin && (
            <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4 pb-4 border-b border-slate-100 text-xs">
              <input required type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="colleague@company.com" className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <input value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Full name" className="px-2.5 py-2 border border-slate-300 rounded-lg" />
              <select value={invRole} onChange={(e) => setInvRole(e.target.value as UserRole)} className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                {Object.entries(ROLE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
              <button type="submit" className="px-3 py-2 font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer">
                Invite Member
              </button>
            </form>
          )}
          <div className="divide-y divide-slate-100 text-xs">
            {data.members.map((m) => (
              <div key={m.uid} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{m.displayName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{m.email}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-slate-800 font-medium">{ROLE_LABELS[m.role]}</p>
                  <p className="text-[11px] text-slate-500">{m.status}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Workspace Separation Controls */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 font-display">
              {data.org.isDemo ? 'Demonstration Data Isolation' : 'Workspace Lifecycle'}
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              {data.org.isDemo
                ? 'This workspace contains illustrative sample records clearly isolated from any real business finances. You can create a clean live business workspace or delete the demonstration data at any time.'
                : 'Live business workspace data is isolated from demonstration workspaces and protected by organisation membership access rules.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                downloadSourceArchive().catch((err) => {
                  console.error('Download failed:', err);
                });
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              Download Source (.zip)
            </button>
            <button
              type="button"
              onClick={onCreateCleanLiveWorkspace}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer whitespace-nowrap"
            >
              Create Live Workspace
            </button>
            {canAdmin && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {data.org.isDemo ? 'Delete Demo Data' : 'Delete Workspace'}
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={data.org.isDemo ? 'Delete Demonstration Workspace' : 'Delete Workspace'}
        message={`Permanently remove "${data.org.name}" and all linked shipments, documents, checks, and disputes?`}
        confirmLabel="Delete Permanently"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await onDeleteWorkspace();
        }}
      />
    </div>
  );
}
