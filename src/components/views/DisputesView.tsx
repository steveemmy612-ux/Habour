import React, { useState } from 'react';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import {
  DISPUTE_STATUSES,
  type CurrencyCode,
  type DisputeCase,
  type DisputeStatus,
} from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { cleanId } from '../../lib/workspace-service';
import { formatMoney, roundMoney } from '../../lib/financial-engine';
import { DisputeStatusText, EmptyState, Modal, PageHeader } from '../ui/StatusText';

interface DisputesViewProps {
  data: WorkspaceSnapshot;
  canEdit: boolean;
  actorUid: string;
  onSaveDispute: (dispute: DisputeCase, isNew: boolean) => Promise<void>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'NGN', 'EUR', 'GBP', 'CNY', 'AED', 'CAD', 'ZAR'];

export function DisputesView({ data, canEdit, actorUid, onSaveDispute }: DisputesViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(data.disputes[0]?.id ?? null);
  const [draft, setDraft] = useState<DisputeCase | null>(null);
  const [creating, setCreating] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiOutput, setAiOutput] = useState<{ mode: string; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const selected = data.disputes.find((d) => d.id === selectedId) ?? null;

  const openNewDispute = () => {
    const firstShip = data.shipments[0];
    const now = new Date().toISOString();
    setDraft({
      id: cleanId('dsp'),
      orgId: data.org.id,
      discrepancyId: '',
      shipmentId: firstShip?.id ?? '',
      shipmentRef: firstShip?.referenceNumber ?? '',
      invoiceRef: '',
      counterpartyName: firstShip?.freightForwarder || firstShip?.supplierName || '',
      disputedAmount: '0.00',
      recoveryAmount: '0.00',
      currency: firstShip?.currency ?? data.org.baseCurrency,
      reason: '',
      contractTerms: '',
      evidenceSummary: '',
      draftLetter: '',
      status: 'Draft',
      submissionDate: '',
      responseDeadline: '',
      counterpartyResponse: '',
      resolutionNotes: '',
      internalNotes: '',
      evidenceRefs: [],
      approvedByHuman: false,
      isDemo: data.org.isDemo,
      createdBy: actorUid,
      createdAt: now,
      updatedAt: now,
    });
    setCreating(true);
  };

  const handleSave = async (updated: DisputeCase, isNewFlag = false) => {
    setSaving(true);
    try {
      await onSaveDispute(
        {
          ...updated,
          disputedAmount: roundMoney(updated.disputedAmount),
          recoveryAmount: roundMoney(updated.recoveryAmount),
          updatedAt: new Date().toISOString(),
        },
        isNewFlag
      );
      setSelectedId(updated.id);
      setCreating(false);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const handleAiAssist = async (
    caseItem: DisputeCase,
    mode: 'letter' | 'email' | 'questions' | 'response_summary'
  ) => {
    setAiLoading(true);
    setAiError(null);
    setAiOutput(null);
    try {
      const resp = await fetch('/api/ai/dispute-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          shipmentRef: caseItem.shipmentRef || 'N/A',
          invoiceRef: caseItem.invoiceRef || 'N/A',
          counterpartyName: caseItem.counterpartyName,
          currency: caseItem.currency,
          disputedAmount: caseItem.disputedAmount,
          reason: caseItem.reason || 'Variance under review',
          contractTerms: caseItem.contractTerms,
          evidenceList: caseItem.evidenceRefs.map(
            (e) => `${e.documentName}${e.referenceNumber ? ` (Ref ${e.referenceNumber})` : ''}${e.pageNumber ? ` p.${e.pageNumber}` : ''}`
          ),
          counterpartyResponse: caseItem.counterpartyResponse,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Unable to generate draft.');
      }
      const json = await resp.json();
      setAiOutput({ mode, text: json.draft || '' });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach dispute assistant.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Dispute Management Centre"
        subtitle="Manage evidence-backed billing challenges from Draft to Resolved recovery. All AI-generated drafts require human approval before submission."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={openNewDispute}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> New Dispute Case
            </button>
          )
        }
      />

      {data.disputes.length === 0 ? (
        <EmptyState
          title="No dispute cases open"
          description="Escalate a verified discrepancy from the Discrepancy Centre or open a new dispute case manually."
          actionLabel={canEdit ? 'Create Dispute Case' : undefined}
          onAction={canEdit ? openNewDispute : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Case List */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 h-fit overflow-hidden">
            {data.disputes.map((dsp) => (
              <button
                key={dsp.id}
                type="button"
                onClick={() => {
                  setSelectedId(dsp.id);
                  setAiOutput(null);
                  setAiError(null);
                }}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selectedId === dsp.id ? 'bg-[#F0FDFA]' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{dsp.counterpartyName}</p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {dsp.shipmentRef} · {dsp.invoiceRef || 'No Ref'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(dsp.disputedAmount, dsp.currency)}
                    </p>
                    <DisputeStatusText status={dsp.status} />
                  </div>
                </div>
                {Number(dsp.recoveryAmount) > 0 && (
                  <p className="text-[11px] text-emerald-700 font-mono tabular-nums mt-1.5">
                    Confirmed recovery: {formatMoney(dsp.recoveryAmount, dsp.currency)}
                  </p>
                )}
              </button>
            ))}
          </div>

          {/* Active Dispute Workbench */}
          {selected && (
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-[11px] font-mono text-slate-500">
                    {selected.id} · {selected.shipmentRef} · {selected.invoiceRef}
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 font-display mt-0.5">
                    {selected.counterpartyName}
                  </h2>
                  <div className="flex items-center gap-3 mt-1 text-xs">
                    <DisputeStatusText status={selected.status} />
                    <span className="text-slate-300">·</span>
                    <span className={selected.approvedByHuman ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                      {selected.approvedByHuman ? 'Human approved' : 'Draft — pending human approval'}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">Disputed Amount</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {formatMoney(selected.disputedAmount, selected.currency)}
                  </p>
                </div>
              </div>

              {/* Lifecycle Controls */}
              {canEdit && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Case Status</label>
                    <select
                      value={selected.status}
                      onChange={(e) => handleSave({ ...selected, status: e.target.value as DisputeStatus })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {DISPUTE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Confirmed Recovery ({selected.currency})</label>
                    <input
                      defaultValue={selected.recoveryAmount}
                      key={`${selected.id}_${selected.recoveryAmount}`}
                      onBlur={(e) => {
                        if (e.target.value !== selected.recoveryAmount) {
                          handleSave({ ...selected, recoveryAmount: e.target.value });
                        }
                      }}
                      className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave({ ...selected, approvedByHuman: !selected.approvedByHuman })}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                        selected.approvedByHuman
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-[#0F766E] text-white border-[#0F766E] hover:bg-[#0D9488]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {selected.approvedByHuman ? 'Approved' : 'Approve Draft'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">Reason for Dispute</h3>
                  <p className="text-slate-700 leading-relaxed">{selected.reason || '—'}</p>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">Contractual / Quotation Terms</h3>
                  <p className="text-slate-700 leading-relaxed">{selected.contractTerms || 'None recorded.'}</p>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">Counterparty Response</h3>
                  <textarea
                    rows={2}
                    disabled={!canEdit}
                    defaultValue={selected.counterpartyResponse}
                    key={`${selected.id}_resp`}
                    onBlur={(e) => {
                      if (e.target.value !== selected.counterpartyResponse) {
                        handleSave({ ...selected, counterpartyResponse: e.target.value });
                      }
                    }}
                    placeholder="Paste counterparty reply here..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* AI Dispute Assistant */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Evidence-Grounded Dispute Assistant</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['letter', 'Draft Letter'],
                      ['email', 'Email Draft'],
                      ['questions', 'Ask Forwarder'],
                      ['response_summary', 'Summarize Reply'],
                    ] as const).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAiAssist(selected, mode)}
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer disabled:opacity-50"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {aiLoading && <p className="text-xs text-slate-500 py-3">Preparing evidence-grounded draft...</p>}
                {aiError && <p className="text-xs text-red-700 py-2">{aiError}</p>}

                {aiOutput && (
                  <div className="mb-3 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Generated Draft ({aiOutput.mode.replace('_', ' ')}) — Human Review Required
                      </span>
                      <div className="flex items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleSave({ ...selected, draftLetter: aiOutput.text, approvedByHuman: false })}
                            className="text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
                          >
                            Save to Case
                          </button>
                        )}
                        <button type="button" onClick={() => setAiOutput(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                      {aiOutput.text}
                    </pre>
                  </div>
                )}

                {selected.draftLetter && (
                  <div>
                    <h4 className="text-[11px] font-semibold text-slate-600 mb-1">Saved Case Draft Letter</h4>
                    <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                      {selected.draftLetter}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Dispute Modal */}
      <Modal
        open={creating && Boolean(draft)}
        title="Open New Dispute Case"
        subtitle="New disputes start in Draft status pending human review and approval."
        onClose={() => {
          setCreating(false);
          setDraft(null);
        }}
        maxWidth="max-w-xl"
      >
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSave(draft, true);
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-700 mb-1">Shipment</label>
              <select
                value={draft.shipmentId}
                onChange={(e) => {
                  const s = data.shipments.find((x) => x.id === e.target.value);
                  setDraft({
                    ...draft,
                    shipmentId: s?.id ?? '',
                    shipmentRef: s?.referenceNumber ?? '',
                    currency: s?.currency ?? draft.currency,
                  });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {data.shipments.map((s) => (
                  <option key={s.id} value={s.id}>{s.referenceNumber} — {s.supplierName}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Counterparty *</label>
                <input
                  required
                  value={draft.counterpartyName}
                  onChange={(e) => setDraft({ ...draft, counterpartyName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Invoice Reference</label>
                <input
                  value={draft.invoiceRef}
                  onChange={(e) => setDraft({ ...draft, invoiceRef: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Disputed Amount *</label>
                <input
                  required
                  value={draft.disputedAmount}
                  onChange={(e) => setDraft({ ...draft, disputedAmount: e.target.value })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Currency</label>
                <select
                  value={draft.currency}
                  onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Reason for Dispute *</label>
              <textarea
                required
                rows={3}
                value={draft.reason}
                onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Relevant Quotation / Contract Terms</label>
              <textarea
                rows={2}
                value={draft.contractTerms}
                onChange={(e) => setDraft({ ...draft, contractTerms: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setDraft(null);
                }}
                className="px-4 py-2 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Creating...' : 'Create Draft Case'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
