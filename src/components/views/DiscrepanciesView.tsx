import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import type { Discrepancy } from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { formatMoney } from '../../lib/financial-engine';
import {
  EmptyState,
  Modal,
  PageHeader,
  SeverityText,
  VerificationStatusText,
} from '../ui/StatusText';

interface DiscrepanciesViewProps {
  data: WorkspaceSnapshot;
  canEdit: boolean;
  onUpdateDiscrepancy: (disc: Discrepancy) => Promise<void>;
  onEscalateToDispute: (disc: Discrepancy) => Promise<void>;
}

const FILTER_OPTIONS = [
  'ALL',
  'HIGH_PRIORITY',
  'PENDING',
  'DUPLICATE',
  'ADDITIONAL',
  'RESOLVED',
] as const;

export function DiscrepanciesView({
  data,
  canEdit,
  onUpdateDiscrepancy,
  onEscalateToDispute,
}: DiscrepanciesViewProps) {
  const [filter, setFilter] = useState<(typeof FILTER_OPTIONS)[number]>('ALL');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<Discrepancy | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.discrepancies.filter((d) => {
      if (filter === 'HIGH_PRIORITY' && d.severity !== 'High') return false;
      if (filter === 'PENDING' && !['Open', 'Under Investigation'].includes(d.resolutionStatus)) return false;
      if (filter === 'DUPLICATE' && !/duplicate/i.test(d.description + ' ' + d.chargeCategory)) return false;
      if (filter === 'ADDITIONAL' && !/additional|demurrage|storage|terminal/i.test(d.chargeCategory + ' ' + d.description)) return false;
      if (filter === 'RESOLVED' && !['Resolved', 'Accepted (Valid Charge)'].includes(d.resolutionStatus)) return false;
      if (!q) return true;
      return (
        d.shipmentRef.toLowerCase().includes(q) ||
        d.invoiceRef.toLowerCase().includes(q) ||
        d.chargeCategory.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q)
      );
    });
  }, [data.discrepancies, filter, search]);

  const handleSave = async () => {
    if (!active) return;
    setSaving(true);
    try {
      await onUpdateDiscrepancy({ ...active, updatedAt: new Date().toISOString() });
      setActive(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Discrepancy Detection & Investigation"
        subtitle="Review measurable variances flagged by the deterministic verification engine. Never assume an inconsistency is fraud before examining the evidence."
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search shipment, invoice, category..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setFilter(opt)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                filter === opt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt === 'ALL'
                ? 'All'
                : opt === 'HIGH_PRIORITY'
                ? 'High Priority'
                : opt === 'PENDING'
                ? 'Pending'
                : opt === 'DUPLICATE'
                ? 'Duplicates'
                : opt === 'ADDITIONAL'
                ? 'Additional'
                : 'Resolved'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No discrepancies match this view"
          description="Run the Cost Verification Engine on your shipments to detect quoted vs invoiced variances, duplicates, arithmetic errors, and unquoted fees."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Shipment / Invoice</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Priority & Status</th>
                  <th className="py-2.5 px-4 text-right">Expected</th>
                  <th className="py-2.5 px-4 text-right">Actual</th>
                  <th className="py-2.5 px-4 text-right">Difference</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{d.shipmentRef}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{d.invoiceRef || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 font-medium">{d.chargeCategory}</div>
                      <div className="text-[11px] text-slate-500">{d.resolutionStatus}</div>
                    </td>
                    <td className="py-3 px-4">
                      <SeverityText severity={d.severity} />
                      <div className="mt-0.5">
                        <VerificationStatusText outcome={d.verificationStatus} />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatMoney(d.expectedAmount, d.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(d.actualAmount, d.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-700 whitespace-nowrap">
                      {Number(d.difference) > 0 ? '+' : ''}
                      {formatMoney(d.difference, d.currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActive({ ...d })}
                        className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                      >
                        Investigate
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(active)}
        title={`Investigate Discrepancy — ${active?.shipmentRef ?? ''}`}
        subtitle={`${active?.chargeCategory ?? ''} · Invoice ${active?.invoiceRef || 'Unlinked'}`}
        onClose={() => setActive(null)}
        maxWidth="max-w-2xl"
      >
        {active && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-4 py-3 px-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <p className="text-[11px] text-slate-500">Expected</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatMoney(active.expectedAmount, active.currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Actual</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatMoney(active.actualAmount, active.currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Difference</p>
                <p className="font-mono tabular-nums font-semibold text-red-700 mt-0.5">
                  {Number(active.difference) > 0 ? '+' : ''}
                  {formatMoney(active.difference, active.currency)}
                </p>
              </div>
            </div>

            <div>
              <p className="font-semibold text-slate-900 mb-1">Finding Description</p>
              <p className="text-slate-700 leading-relaxed">{active.description}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Resolution Status</label>
                <select
                  disabled={!canEdit}
                  value={active.resolutionStatus}
                  onChange={(e) =>
                    setActive({ ...active, resolutionStatus: e.target.value as Discrepancy['resolutionStatus'] })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Open">Open</option>
                  <option value="Under Investigation">Under Investigation</option>
                  <option value="Escalated to Dispute">Escalated to Dispute</option>
                  <option value="Accepted (Valid Charge)">Accepted (Valid Charge)</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Assigned Reviewer</label>
                <input
                  disabled={!canEdit}
                  value={active.assignedReviewer}
                  onChange={(e) => setActive({ ...active, assignedReviewer: e.target.value })}
                  placeholder="reviewer@company.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Investigation Notes</label>
              <textarea
                rows={4}
                disabled={!canEdit}
                value={active.notes}
                onChange={(e) => setActive({ ...active, notes: e.target.value })}
                placeholder="Document findings, communications, and evidence checked..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            {active.evidenceRefs.length > 0 && (
              <div>
                <p className="font-semibold text-slate-900 mb-1">Linked Evidence References</p>
                <ul className="space-y-1 text-slate-600">
                  {active.evidenceRefs.map((ref, idx) => (
                    <li key={idx} className="font-mono text-[11px]">
                      {ref.documentName}
                      {ref.referenceNumber ? ` · Ref ${ref.referenceNumber}` : ''}
                      {ref.pageNumber ? ` · p.${ref.pageNumber}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {canEdit && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={async () => {
                    const target = active;
                    setActive(null);
                    await onEscalateToDispute(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer"
                >
                  Create Dispute Case <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActive(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Notes'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
