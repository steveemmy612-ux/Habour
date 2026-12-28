import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { formatMoney } from '../../lib/financial-engine';
import { DisputeStatusText, EmptyState, PageHeader, VerificationStatusText } from '../ui/StatusText';

export function EvidenceView({ data }: { data: WorkspaceSnapshot }) {
  const [shipmentId, setShipmentId] = useState(data.shipments[0]?.id ?? '');
  const shipment = data.shipments.find((s) => s.id === shipmentId) ?? data.shipments[0];

  if (!shipment) {
    return (
      <div>
        <PageHeader
          title="Evidence Repository & Lineage"
          subtitle="Full traceable chain linking Shipment → Documents → Extracted Data → Verification → Discrepancy → Dispute → Resolution."
        />
        <EmptyState
          title="No evidence chains available"
          description="Once you register a shipment and attach documents, its complete verification and dispute lineage will appear here."
        />
      </div>
    );
  }

  const docs = data.documents.filter((d) => d.shipmentId === shipment.id);
  const checks = data.verificationResults.filter((v) => v.shipmentId === shipment.id);
  const discrepancies = data.discrepancies.filter((d) => d.shipmentId === shipment.id);
  const disputes = data.disputes.filter((dsp) => dsp.shipmentId === shipment.id);

  return (
    <div>
      <PageHeader
        title="Evidence Repository & Lineage"
        subtitle="Trace every financial finding directly back to its source shipment, original document, page reference, and dispute outcome."
        actions={
          <select
            value={shipment.id}
            onChange={(e) => setShipmentId(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            {data.shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.referenceNumber} — {s.supplierName}
              </option>
            ))}
          </select>
        }
      />

      {/* Horizontal Chain Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 flex flex-wrap items-center gap-3 text-xs">
        <ChainNode label="Shipment" value={shipment.referenceNumber} />
        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        <ChainNode label="Documents" value={`${docs.length} linked`} />
        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        <ChainNode label="Checks" value={`${checks.length} rules`} />
        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        <ChainNode label="Discrepancies" value={`${discrepancies.length} flagged`} />
        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        <ChainNode label="Disputes" value={`${disputes.length} cases`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">
            Source Documents & Extracted Fields ({docs.length})
          </h2>
          {docs.length === 0 ? (
            <p className="text-xs text-slate-400">No source documents attached to this shipment.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {docs.map((d) => (
                <div key={d.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-slate-900">{d.fileName}</span>
                    <span className="text-[11px] text-slate-500 shrink-0">{d.category}</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Ref: {d.referenceNumber || '—'} · Total: {formatMoney(d.totalAmount, d.currency)} · {d.reviewStatus}
                  </p>
                  {d.extractedFields.length > 0 && (
                    <div className="mt-2 space-y-1 pl-3 border-l border-slate-200">
                      {d.extractedFields.map((f, idx) => (
                        <p key={idx} className="text-[11px] text-slate-600">
                          <span className="font-medium">{f.label}:</span> {f.value}
                          {f.pageNumber ? ` (p.${f.pageNumber})` : ''}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">
              Verification Outcomes ({checks.length})
            </h2>
            <div className="divide-y divide-slate-100">
              {checks.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="text-slate-900 font-medium truncate">{c.ruleName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{c.ruleCode}</p>
                  </div>
                  <VerificationStatusText outcome={c.outcome} />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 font-display mb-3">
              Linked Dispute Cases ({disputes.length})
            </h2>
            {disputes.length === 0 ? (
              <p className="text-xs text-slate-400">No disputes opened for this shipment.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {disputes.map((dsp) => (
                  <div key={dsp.id} className="py-2.5 text-xs flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{dsp.counterpartyName}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        Disputed: {formatMoney(dsp.disputedAmount, dsp.currency)} · Recovered: {formatMoney(dsp.recoveryAmount, dsp.currency)}
                      </p>
                    </div>
                    <DisputeStatusText status={dsp.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChainNode({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
      <span className="text-[10px] text-slate-500 block">{label}</span>
      <span className="font-mono font-semibold text-slate-900">{value}</span>
    </div>
  );
}
