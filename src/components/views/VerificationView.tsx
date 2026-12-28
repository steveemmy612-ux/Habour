import React, { useMemo, useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { VerificationOutcome } from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { formatMoney } from '../../lib/financial-engine';
import { EmptyState, PageHeader, VerificationStatusText } from '../ui/StatusText';

interface VerificationViewProps {
  data: WorkspaceSnapshot;
  mode: 'engine' | 'additional_charges';
  canEdit: boolean;
  onRunAllVerifications: () => Promise<void>;
  onRunVerification: (shipmentId: string) => Promise<void>;
}

export function VerificationView({
  data,
  mode,
  canEdit,
  onRunAllVerifications,
  onRunVerification,
}: VerificationViewProps) {
  const [shipmentFilter, setShipmentFilter] = useState('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | VerificationOutcome>('ALL');
  const [running, setRunning] = useState(false);
  const [briefing, setBriefing] = useState<string | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  const results = useMemo(() => {
    return data.verificationResults.filter((r) => {
      if (mode === 'additional_charges' && !/additional|demurrage|storage|terminal|line item|documentation/i.test(r.chargeCategory + ' ' + r.ruleName)) {
        return false;
      }
      if (shipmentFilter !== 'ALL' && r.shipmentId !== shipmentFilter) return false;
      if (outcomeFilter !== 'ALL' && r.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [data.verificationResults, mode, shipmentFilter, outcomeFilter]);

  const additionalInvoices = useMemo(() => {
    return data.financialRecords.filter(
      (r) =>
        r.recordType === 'invoice' &&
        !/freight|shipping|commercial/i.test(r.category) &&
        (shipmentFilter === 'ALL' || r.shipmentId === shipmentFilter)
    );
  }, [data.financialRecords, shipmentFilter]);

  const handleRun = async () => {
    setRunning(true);
    try {
      if (shipmentFilter === 'ALL') {
        await onRunAllVerifications();
      } else {
        await onRunVerification(shipmentFilter);
      }
    } finally {
      setRunning(false);
    }
  };

  const handleGenerateBriefing = async () => {
    const targetShip =
      shipmentFilter !== 'ALL'
        ? data.shipments.find((s) => s.id === shipmentFilter)
        : data.shipments[0];
    if (!targetShip) return;
    const shipFindings = data.verificationResults.filter((r) => r.shipmentId === targetShip.id);
    setBriefingLoading(true);
    setBriefingError(null);
    setBriefing(null);
    try {
      const resp = await fetch('/api/ai/explain-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipmentRef: targetShip.referenceNumber,
          currency: targetShip.currency,
          findings: shipFindings.map((f) => ({
            ruleName: f.ruleName,
            outcome: f.outcome,
            expectedAmount: f.expectedAmount,
            actualAmount: f.actualAmount,
            difference: f.difference,
            explanation: f.explanation,
            missingInfo: f.missingInfo,
          })),
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to generate verification briefing.');
      }
      const json = await resp.json();
      setBriefing(json.briefing || 'No briefing returned.');
    } catch (err) {
      setBriefingError(err instanceof Error ? err.message : 'Unable to generate AI briefing.');
    } finally {
      setBriefingLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={mode === 'engine' ? 'Cost Verification Engine' : 'Additional Charges Intelligence'}
        subtitle={
          mode === 'engine'
            ? 'Deterministic decimal-safe comparisons across quotations, invoices, duplicates, taxes, currencies, and supporting documentation.'
            : 'Examine demurrage, detention, terminal handling, port storage, documentation, and clearing charges against quotation and service evidence.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={briefingLoading || data.shipments.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
              {briefingLoading ? 'Drafting Briefing...' : 'AI Briefing'}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={handleRun}
                disabled={running || data.shipments.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Running Checks...' : shipmentFilter === 'ALL' ? 'Verify All Shipments' : 'Re-run Shipment Check'}
              </button>
            )}
          </>
        }
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <select
          value={shipmentFilter}
          onChange={(e) => setShipmentFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg max-w-xs"
        >
          <option value="ALL">All Shipments ({data.shipments.length})</option>
          {data.shipments.map((s) => (
            <option key={s.id} value={s.id}>{s.referenceNumber} — {s.supplierName}</option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(['ALL', 'DISCREPANCY DETECTED', 'REQUIRES REVIEW', 'VERIFIED', 'INSUFFICIENT EVIDENCE'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setOutcomeFilter(st)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                outcomeFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'All Outcomes' : st === 'DISCREPANCY DETECTED' ? 'Discrepancy' : st === 'REQUIRES REVIEW' ? 'Review' : st === 'VERIFIED' ? 'Verified' : 'Missing Evidence'}
            </button>
          ))}
        </div>
      </div>

      {briefingError && (
        <div className="mb-5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {briefingError}
        </div>
      )}

      {briefing && (
        <div className="mb-6 p-5 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-[#0F766E]">
              Qualitative AI Briefing (Numbers sourced directly from deterministic engine)
            </h3>
            <button type="button" onClick={() => setBriefing(null)} className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer">
              Dismiss
            </button>
          </div>
          <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{briefing}</div>
        </div>
      )}

      {mode === 'additional_charges' && additionalInvoices.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-6">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900 font-display">
              Ancillary & Additional Charge Invoices ({additionalInvoices.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50/70 text-[11px] text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Invoice Ref</th>
                  <th className="py-2.5 px-4">Charge Type</th>
                  <th className="py-2.5 px-4">Shipment</th>
                  <th className="py-2.5 px-4">Counterparty</th>
                  <th className="py-2.5 px-4 text-right">Billed Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {additionalInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-4 font-mono font-medium text-slate-900">{inv.referenceNumber}</td>
                    <td className="py-3 px-4 text-slate-700">{inv.category}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{inv.shipmentRef}</td>
                    <td className="py-3 px-4 text-slate-600">{inv.counterpartyName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">{formatMoney(inv.totalAmount, inv.currency)}</td>
                    <td className="py-3 px-4 text-slate-700">{inv.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {results.length === 0 ? (
        <EmptyState
          title="No verification checks found"
          description="Select a shipment and run verification to compare quotations, invoices, duplicates, arithmetic totals, and supporting evidence."
          actionLabel={canEdit && data.shipments.length > 0 ? 'Run Verification Now' : undefined}
          onAction={canEdit && data.shipments.length > 0 ? handleRun : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Rule / Shipment</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Expected</th>
                  <th className="py-2.5 px-4 text-right">Actual</th>
                  <th className="py-2.5 px-4 text-right">Difference</th>
                  <th className="py-2.5 px-4">Finding & Evidence Needed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-slate-50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{r.ruleName}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {r.ruleCode} · {r.shipmentRef}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <VerificationStatusText outcome={r.outcome} />
                      <div className="text-[11px] text-slate-400 mt-0.5">{r.confidence} conf.</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatMoney(r.expectedAmount, r.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(r.actualAmount, r.currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        Number(r.difference) > 0.5
                          ? 'text-red-700'
                          : Number(r.difference) < -0.5
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {Number(r.difference) > 0 ? '+' : ''}
                      {formatMoney(r.difference, r.currency)}
                    </td>
                    <td className="py-3 px-4 max-w-[360px]">
                      <p className="text-slate-700 leading-relaxed">{r.explanation}</p>
                      {r.missingInfo && (
                        <p className="text-[11px] text-amber-700 mt-1">
                          Missing evidence: {r.missingInfo}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
