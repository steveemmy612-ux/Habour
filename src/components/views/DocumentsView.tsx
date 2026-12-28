import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileText, Trash2, Upload, AlertCircle } from 'lucide-react';
import {
  DOCUMENT_CATEGORIES,
  type CurrencyCode,
  type DocumentCategory,
  type DocumentLineItem,
  type ExtractedField,
  type FinancialRecord,
  type RecordType,
  type TradeDocument,
} from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { cleanId } from '../../lib/workspace-service';
import { formatMoney, roundMoney, sumLineItems } from '../../lib/financial-engine';
import { ConfirmDialog, EmptyState, Modal, PageHeader } from '../ui/StatusText';

interface DocumentsViewProps {
  data: WorkspaceSnapshot;
  canEdit: boolean;
  actorUid: string;
  onSaveDocument: (doc: TradeDocument, linkedRecord?: FinancialRecord) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'NGN', 'EUR', 'GBP', 'CNY', 'AED', 'CAD', 'ZAR'];

function inferRecordType(category: DocumentCategory): RecordType {
  if (/quotation/i.test(category)) return 'quotation';
  if (/purchase order/i.test(category)) return 'purchase_order';
  if (/payment/i.test(category)) return 'payment';
  if (/agreement|contract/i.test(category)) return 'agreement';
  return 'invoice';
}

export function DocumentsView({
  data,
  canEdit,
  actorUid,
  onSaveDocument,
  onDeleteDocument,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reviewDoc, setReviewDoc] = useState<TradeDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TradeDocument | null>(null);
  const [createLinkedRecord, setCreateLinkedRecord] = useState(true);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return data.documents.filter((d) => categoryFilter === 'ALL' || d.category === categoryFilter);
  }, [data.documents, categoryFilter]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadError(null);
    setUploading(true);

    try {
      const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
      const isSpreadsheet = /\.(xlsx|xls|csv)$/i.test(file.name);
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(binary);

      let extractedText = '';
      if (isSpreadsheet) {
        const parseResp = await fetch('/api/documents/parse-spreadsheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64Data }),
        });
        if (!parseResp.ok) {
          const err = await parseResp.json().catch(() => ({}));
          throw new Error(err.error || 'Spreadsheet parsing failed.');
        }
        const parsed = await parseResp.json();
        extractedText = parsed.text || '';
      }

      const aiResp = await fetch('/api/ai/extract-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || (isSpreadsheet ? 'text/csv' : 'application/pdf'),
          base64Data: isSpreadsheet ? undefined : base64Data,
          extractedText: isSpreadsheet ? extractedText : undefined,
        }),
      });

      const now = new Date().toISOString();
      if (!aiResp.ok) {
        const err = await aiResp.json().catch(() => ({}));
        // Still allow manual human entry & review if AI extraction reports an error
        setUploadError(err.error || 'Automatic extraction unavailable. Review and complete fields manually.');
        const fallbackDoc: TradeDocument = {
          id: cleanId('doc'),
          orgId: data.org.id,
          shipmentId: data.shipments[0]?.id ?? '',
          shipmentRef: data.shipments[0]?.referenceNumber ?? '',
          fileName: file.name,
          fileFormat: ext,
          fileSizeBytes: file.size,
          category: 'Freight invoice',
          referenceNumber: '',
          counterpartyName: '',
          issueDate: now.slice(0, 10),
          currency: data.org.baseCurrency,
          subtotal: '0.00',
          taxAmount: '0.00',
          totalAmount: '0.00',
          reviewStatus: 'Pending Review',
          extractionConfidence: 'Uncertain',
          extractedFields: [],
          lineItems: [],
          rawTextExcerpt: extractedText.slice(0, 4000),
          version: 1,
          isDemo: data.org.isDemo,
          createdBy: actorUid,
          createdAt: now,
          updatedAt: now,
        };
        setReviewDoc(fallbackDoc);
        setCreateLinkedRecord(true);
        return;
      }

      const { extraction } = await aiResp.json();
      const matchedShipment = data.shipments.find(
        (s) =>
          extraction.shipmentRef &&
          s.referenceNumber.toLowerCase().includes(String(extraction.shipmentRef).toLowerCase())
      );
      const docCurrency: CurrencyCode = CURRENCIES.includes(extraction.currency)
        ? extraction.currency
        : data.org.baseCurrency;

      const lineItems: DocumentLineItem[] = (extraction.lineItems || []).map(
        (li: Partial<DocumentLineItem>, idx: number) => ({
          id: `li_${Date.now()}_${idx}`,
          description: li.description || 'Line item',
          category: li.category || 'General',
          quantity: li.quantity || '1',
          unitPrice: li.unitPrice || li.lineTotal || '0.00',
          taxRate: li.taxRate || '0',
          taxAmount: li.taxAmount || '0.00',
          lineTotal: roundMoney(li.lineTotal || 0),
          currency: docCurrency,
          pageNumber: li.pageNumber || 1,
        })
      );

      const extractedFields: ExtractedField[] = (extraction.extractedFields || []).map(
        (f: Partial<ExtractedField>) => ({
          key: f.key || 'field',
          label: f.label || f.key || 'Field',
          value: f.value || '',
          confidence: f.confidence || 'Uncertain',
          pageNumber: f.pageNumber,
          sourceExcerpt: f.sourceExcerpt,
          validationStatus: 'Pending',
        })
      );

      const docCategory: DocumentCategory = DOCUMENT_CATEGORIES.includes(extraction.category)
        ? extraction.category
        : 'Other supporting document';

      const sums = sumLineItems(lineItems);

      setReviewDoc({
        id: cleanId('doc'),
        orgId: data.org.id,
        shipmentId: matchedShipment?.id ?? data.shipments[0]?.id ?? '',
        shipmentRef: matchedShipment?.referenceNumber ?? data.shipments[0]?.referenceNumber ?? '',
        fileName: file.name,
        fileFormat: ext,
        fileSizeBytes: file.size,
        category: docCategory,
        referenceNumber: extraction.referenceNumber || '',
        counterpartyName: extraction.counterpartyName || '',
        issueDate: extraction.issueDate || now.slice(0, 10),
        currency: docCurrency,
        subtotal: roundMoney(extraction.subtotal || sums.subtotal),
        taxAmount: roundMoney(extraction.taxAmount || sums.taxTotal),
        totalAmount: roundMoney(extraction.totalAmount || sums.grandTotal),
        reviewStatus: 'Pending Review',
        extractionConfidence: extraction.extractionConfidence || 'Uncertain',
        extractedFields,
        lineItems,
        rawTextExcerpt: String(extraction.rawTextExcerpt || extractedText || '').slice(0, 6000),
        version: 1,
        isDemo: data.org.isDemo,
        createdBy: actorUid,
        createdAt: now,
        updatedAt: now,
      });
      setCreateLinkedRecord(true);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process document.');
    } finally {
      setUploading(false);
    }
  };

  const handleCorrectField = (index: number, newValue: string) => {
    if (!reviewDoc) return;
    const updated = [...reviewDoc.extractedFields];
    const current = updated[index];
    updated[index] = {
      ...current,
      correctedFrom: current.correctedFrom ?? current.value,
      value: newValue,
      validationStatus: 'Corrected',
      correctedAt: new Date().toISOString(),
    };
    setReviewDoc({ ...reviewDoc, extractedFields: updated });
  };

  const handleApproveAndSave = async () => {
    if (!reviewDoc) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const matchedShip = data.shipments.find((s) => s.id === reviewDoc.shipmentId);
      const approvedDoc: TradeDocument = {
        ...reviewDoc,
        shipmentRef: matchedShip?.referenceNumber ?? reviewDoc.shipmentRef,
        reviewStatus: 'Approved',
        updatedAt: now,
      };

      let linkedRecord: FinancialRecord | undefined;
      if (createLinkedRecord && approvedDoc.referenceNumber.trim()) {
        linkedRecord = {
          id: cleanId('fr'),
          orgId: data.org.id,
          shipmentId: approvedDoc.shipmentId,
          shipmentRef: approvedDoc.shipmentRef,
          documentId: approvedDoc.id,
          recordType: inferRecordType(approvedDoc.category),
          category: approvedDoc.category,
          referenceNumber: approvedDoc.referenceNumber.trim(),
          counterpartyName: approvedDoc.counterpartyName,
          issueDate: approvedDoc.issueDate || now.slice(0, 10),
          currency: approvedDoc.currency,
          subtotal: roundMoney(approvedDoc.subtotal),
          taxAmount: roundMoney(approvedDoc.taxAmount),
          discountAmount: '0.00',
          totalAmount: roundMoney(approvedDoc.totalAmount),
          lineItems: approvedDoc.lineItems,
          status: 'Active',
          isDemo: data.org.isDemo,
          createdBy: actorUid,
          createdAt: now,
          updatedAt: now,
        };
      }
      await onSaveDocument(approvedDoc, linkedRecord);
      setReviewDoc(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Document Intelligence & Processing"
        subtitle="Upload PDFs, scanned invoices, images, Excel spreadsheets, or CSVs. Every extracted figure requires human review before verification."
        actions={
          canEdit && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Extracting Document...' : 'Upload Trade Document'}
              </button>
            </>
          )
        }
      />

      {uploadError && (
        <div className="mb-5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      <div className="flex items-center gap-3 mb-5">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
        >
          <option value="ALL">All Document Categories ({data.documents.length})</option>
          {DOCUMENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No documents in this view"
          description="Upload a freight quotation, invoice, Bill of Lading, demurrage statement, or Excel breakdown to extract structured financial fields."
          actionLabel={canEdit ? 'Upload Document' : undefined}
          onAction={canEdit ? () => fileInputRef.current?.click() : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Document</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Shipment</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4">Confidence</th>
                  <th className="py-2.5 px-4">Review Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 max-w-[240px]">
                      <div className="font-medium text-slate-900 truncate flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{d.fileName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        {d.fileFormat} · v{d.version} · {d.referenceNumber || 'No Ref'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{d.category}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{d.shipmentRef || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {Number(d.totalAmount) > 0 ? formatMoney(d.totalAmount, d.currency) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-medium ${
                          d.extractionConfidence === 'High'
                            ? 'text-emerald-700'
                            : d.extractionConfidence === 'Medium'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {d.extractionConfidence}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{d.reviewStatus}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewDoc(d);
                          setCreateLinkedRecord(false);
                        }}
                        className="text-xs font-medium text-[#0F766E] hover:underline mr-3 cursor-pointer"
                      >
                        Review
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          className="text-slate-400 hover:text-red-700 cursor-pointer align-middle"
                          aria-label={`Delete ${d.fileName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Extraction Review & Correction Modal */}
      <Modal
        open={Boolean(reviewDoc)}
        title="Review Extracted Document Data"
        subtitle={reviewDoc ? `${reviewDoc.fileName} · Confidence: ${reviewDoc.extractionConfidence}` : ''}
        onClose={() => setReviewDoc(null)}
        maxWidth="max-w-4xl"
      >
        {reviewDoc && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Linked Shipment</label>
                <select
                  value={reviewDoc.shipmentId}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, shipmentId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Unlinked</option>
                  {data.shipments.map((s) => (
                    <option key={s.id} value={s.id}>{s.referenceNumber} — {s.supplierName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Document Category</label>
                <select
                  value={reviewDoc.category}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, category: e.target.value as DocumentCategory })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {DOCUMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reference Number</label>
                <input
                  value={reviewDoc.referenceNumber}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, referenceNumber: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Counterparty</label>
                <input
                  value={reviewDoc.counterpartyName}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, counterpartyName: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
                <select
                  value={reviewDoc.currency}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, currency: e.target.value as CurrencyCode })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subtotal</label>
                <input
                  value={reviewDoc.subtotal}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, subtotal: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Total Amount</label>
                <input
                  value={reviewDoc.totalAmount}
                  onChange={(e) => setReviewDoc({ ...reviewDoc, totalAmount: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg font-semibold"
                />
              </div>
            </div>

            {reviewDoc.extractedFields.length > 0 && (
              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  Extracted Fields & Human Correction History
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {reviewDoc.extractedFields.map((f, idx) => (
                    <div key={`${f.key}_${idx}`} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 items-center text-xs">
                      <div className="sm:col-span-3">
                        <span className="font-medium text-slate-800">{f.label}</span>
                        {f.pageNumber && <span className="text-[11px] text-slate-400 ml-1.5">p.{f.pageNumber}</span>}
                      </div>
                      <div className="sm:col-span-5">
                        <input
                          value={f.value}
                          disabled={!canEdit}
                          onChange={(e) => handleCorrectField(idx, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono"
                        />
                        {f.correctedFrom && (
                          <p className="text-[10px] text-amber-700 mt-0.5">
                            Corrected from: {f.correctedFrom}
                          </p>
                        )}
                      </div>
                      <div className="sm:col-span-4 text-right text-[11px] text-slate-500">
                        <span className={f.confidence === 'High' ? 'text-emerald-700' : 'text-amber-700'}>
                          {f.confidence}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>{f.validationStatus}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {reviewDoc.lineItems.length > 0 && (
              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-900 mb-2">Extracted Line Items ({reviewDoc.lineItems.length})</h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 text-[11px] text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3">Description</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Unit Price</th>
                        <th className="py-2 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reviewDoc.lineItems.map((li) => (
                        <tr key={li.id}>
                          <td className="py-2 px-3 text-slate-800">{li.description}</td>
                          <td className="py-2 px-3 text-slate-500">{li.category}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{li.quantity}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoney(li.unitPrice, li.currency)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatMoney(li.lineTotal, li.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {reviewDoc.rawTextExcerpt && (
              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-900 mb-1.5">Source Text Excerpt</h4>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-600 whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {reviewDoc.rawTextExcerpt}
                </pre>
              </div>
            )}

            {canEdit && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createLinkedRecord}
                    onChange={(e) => setCreateLinkedRecord(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Create/update linked structured financial record for verification
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReviewDoc(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={handleApproveAndSave}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Approve & Save'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Document"
        message={`Delete "${deleteTarget?.fileName ?? ''}" and its extracted fields?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteDocument(id);
        }}
      />
    </div>
  );
}
