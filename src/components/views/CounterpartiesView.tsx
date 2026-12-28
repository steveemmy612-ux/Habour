import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Counterparty } from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { cleanId } from '../../lib/workspace-service';
import { computeDashboardMetrics } from '../../lib/analytics-engine';
import { formatMoney } from '../../lib/financial-engine';
import { ConfirmDialog, EmptyState, Modal, PageHeader } from '../ui/StatusText';

interface CounterpartiesViewProps {
  data: WorkspaceSnapshot;
  canEdit: boolean;
  actorUid: string;
  onSaveCounterparty: (cp: Counterparty) => Promise<void>;
  onDeleteCounterparty: (id: string) => Promise<void>;
}

const CP_TYPES: Counterparty['type'][] = [
  'Supplier',
  'Freight Forwarder',
  'Shipping Company',
  'Clearing Agent',
  'Terminal Operator',
];

export function CounterpartiesView({
  data,
  canEdit,
  actorUid,
  onSaveCounterparty,
  onDeleteCounterparty,
}: CounterpartiesViewProps) {
  const [editing, setEditing] = useState<Counterparty | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Counterparty | null>(null);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);

  const metrics = useMemo(() => computeDashboardMetrics(data), [data]);
  const statMap = useMemo(
    () => new Map(metrics.counterpartyMetrics.map((m) => [m.name, m])),
    [metrics.counterpartyMetrics]
  );

  const filtered = data.counterparties.filter(
    (c) => typeFilter === 'ALL' || c.type === typeFilter
  );

  const openNew = () => {
    const now = new Date().toISOString();
    setEditing({
      id: cleanId('cp'),
      orgId: data.org.id,
      name: '',
      type: 'Freight Forwarder',
      country: '',
      contactName: '',
      email: '',
      phone: '',
      address: '',
      notes: '',
      isDemo: data.org.isDemo,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    try {
      await onSaveCounterparty({
        ...editing,
        name: editing.name.trim(),
        updatedAt: new Date().toISOString(),
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Suppliers & Freight Forwarders"
        subtitle="Track trade counterparties alongside historical shipment counts, billed totals, and discrepancy records. Review patterns neutrally across multiple shipments."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Counterparty
            </button>
          )
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit mb-5 overflow-x-auto max-w-full">
        {['ALL', ...CP_TYPES].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t === 'ALL' ? 'All' : t}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No counterparties recorded"
          description="Add your suppliers, freight forwarders, shipping lines, and clearing agents to compare historical costs and invoice discrepancies."
          actionLabel={canEdit ? 'Add First Counterparty' : undefined}
          onAction={canEdit ? openNew : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cp) => {
            const st = statMap.get(cp.name);
            return (
              <div key={cp.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[#0F766E] font-medium">{cp.type} · {cp.country || 'Unspecified'}</p>
                    <h3 className="text-sm font-semibold text-slate-900 font-display mt-0.5">{cp.name}</h3>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cp)}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                      aria-label={`Delete ${cp.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="text-xs text-slate-600 mt-3 space-y-1">
                  {cp.contactName && <p>Contact: {cp.contactName}</p>}
                  {cp.email && <p className="truncate">{cp.email}</p>}
                  {cp.phone && <p className="font-mono text-[11px]">{cp.phone}</p>}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Shipments</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">{st?.shipments ?? 0}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Billed ({data.org.baseCurrency})</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(st?.billedAmount ?? 0, data.org.baseCurrency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Disputes</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">{st?.disputeCount ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        title="Add Counterparty"
        onClose={() => setEditing(null)}
        maxWidth="max-w-lg"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Company Name *</label>
              <input
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={editing.type}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value as Counterparty['type'] })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {CP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Country</label>
                <input
                  value={editing.country}
                  onChange={(e) => setEditing({ ...editing, country: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Contact Name</label>
                <input
                  value={editing.contactName}
                  onChange={(e) => setEditing({ ...editing, contactName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editing.email}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={editing.phone}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Business Address</label>
                <input
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={editing.notes}
                onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Counterparty'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Counterparty"
        message={`Remove ${deleteTarget?.name ?? ''} from your counterparty directory?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteCounterparty(id);
        }}
      />
    </div>
  );
}
