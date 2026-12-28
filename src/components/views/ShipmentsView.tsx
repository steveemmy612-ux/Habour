import React, { useMemo, useState } from 'react';
import { Play, Plus, Search, Trash2, Edit3, X } from 'lucide-react';
import type {
  CurrencyCode,
  PaymentStatus,
  Shipment,
  ShipmentStatus,
} from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { formatMoney, roundMoney } from '../../lib/financial-engine';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  VerificationStatusText,
} from '../ui/StatusText';

interface ShipmentsViewProps {
  data: WorkspaceSnapshot;
  selectedShipmentId: string | null;
  onSelectShipment: (id: string | null) => void;
  onSaveShipment: (shipment: Shipment, isNew: boolean) => Promise<void>;
  onDeleteShipment: (shipmentId: string) => Promise<void>;
  onRunVerification: (shipmentId: string) => Promise<void>;
  canEdit: boolean;
  actorUid: string;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'NGN', 'EUR', 'GBP', 'CNY', 'AED', 'CAD', 'ZAR'];
const STATUSES: ShipmentStatus[] = ['Planned', 'In Transit', 'At Port', 'Customs Clearance', 'Delivered', 'On Hold'];
const PAYMENT_STATUSES: PaymentStatus[] = ['Unpaid', 'Partially Paid', 'Paid', 'On Hold (Disputed)'];

export function ShipmentsView({
  data,
  selectedShipmentId,
  onSelectShipment,
  onSaveShipment,
  onDeleteShipment,
  onRunVerification,
  canEdit,
  actorUid,
}: ShipmentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editing, setEditing] = useState<Partial<Shipment> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Shipment | null>(null);
  const [saving, setSaving] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.shipments.filter((s) => {
      if (statusFilter !== 'ALL' && s.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.referenceNumber.toLowerCase().includes(q) ||
        s.supplierName.toLowerCase().includes(q) ||
        s.freightForwarder.toLowerCase().includes(q) ||
        s.billOfLading.toLowerCase().includes(q) ||
        s.containerNumber.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }, [data.shipments, search, statusFilter]);

  const selected = useMemo(
    () => data.shipments.find((s) => s.id === selectedShipmentId) ?? null,
    [data.shipments, selectedShipmentId]
  );

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: `shp_${Date.now()}`,
      orgId: data.org.id,
      referenceNumber: `HS-${new Date().getFullYear()}-${String(data.shipments.length + 1).padStart(3, '0')}`,
      customerName: data.org.name,
      supplierName: '',
      freightForwarder: '',
      shippingCompany: '',
      originCountry: '',
      destinationCountry: data.org.country,
      portOfLoading: '',
      portOfDischarge: '',
      description: '',
      goodsCategory: 'General Wholesale',
      quantity: 0,
      cargoWeightKg: 0,
      containerType: '40ft HC',
      containerNumber: '',
      billOfLading: '',
      commercialInvoiceRef: '',
      purchaseOrderRef: '',
      shipmentDate: new Date().toISOString().slice(0, 10),
      expectedArrivalDate: '',
      actualArrivalDate: '',
      status: 'Planned',
      currency: data.org.baseCurrency,
      agreedFreight: '0.00',
      otherAgreedCosts: '0.00',
      additionalCharges: '0.00',
      paymentStatus: 'Unpaid',
      verificationStatus: 'UNVERIFIED',
      isDemo: data.org.isDemo,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.referenceNumber || !editing.supplierName) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const record: Shipment = {
        id: editing.id!,
        orgId: data.org.id,
        referenceNumber: editing.referenceNumber.trim(),
        customerName: editing.customerName?.trim() || data.org.name,
        supplierName: editing.supplierName.trim(),
        freightForwarder: editing.freightForwarder?.trim() || '',
        shippingCompany: editing.shippingCompany?.trim() || '',
        originCountry: editing.originCountry?.trim() || '',
        destinationCountry: editing.destinationCountry?.trim() || '',
        portOfLoading: editing.portOfLoading?.trim() || '',
        portOfDischarge: editing.portOfDischarge?.trim() || '',
        description: editing.description?.trim() || '',
        goodsCategory: editing.goodsCategory?.trim() || '',
        quantity: Number(editing.quantity) || 0,
        cargoWeightKg: Number(editing.cargoWeightKg) || 0,
        containerType: editing.containerType?.trim() || '',
        containerNumber: editing.containerNumber?.trim() || '',
        billOfLading: editing.billOfLading?.trim() || '',
        commercialInvoiceRef: editing.commercialInvoiceRef?.trim() || '',
        purchaseOrderRef: editing.purchaseOrderRef?.trim() || '',
        shipmentDate: editing.shipmentDate || '',
        expectedArrivalDate: editing.expectedArrivalDate || '',
        actualArrivalDate: editing.actualArrivalDate || '',
        status: (editing.status as ShipmentStatus) || 'Planned',
        currency: (editing.currency as CurrencyCode) || data.org.baseCurrency,
        agreedFreight: roundMoney(editing.agreedFreight || 0),
        otherAgreedCosts: roundMoney(editing.otherAgreedCosts || 0),
        additionalCharges: roundMoney(editing.additionalCharges || 0),
        paymentStatus: (editing.paymentStatus as PaymentStatus) || 'Unpaid',
        verificationStatus: editing.verificationStatus || 'UNVERIFIED',
        isDemo: data.org.isDemo,
        createdBy: editing.createdBy || actorUid,
        createdAt: editing.createdAt || now,
        updatedAt: now,
      };
      await onSaveShipment(record, isNew);
      setEditing(null);
      onSelectShipment(record.id);
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (shipmentId: string) => {
    setVerifyingId(shipmentId);
    try {
      await onRunVerification(shipmentId);
    } finally {
      setVerifyingId(null);
    }
  };

  const linkedDocs = selected ? data.documents.filter((d) => d.shipmentId === selected.id) : [];
  const linkedRecords = selected ? data.financialRecords.filter((r) => r.shipmentId === selected.id) : [];
  const linkedResults = selected ? data.verificationResults.filter((v) => v.shipmentId === selected.id) : [];
  const linkedDisputes = selected ? data.disputes.filter((dsp) => dsp.shipmentId === selected.id) : [];

  return (
    <div>
      <PageHeader
        title="Shipment Management"
        subtitle="Create, track, and reconcile import shipments alongside their linked quotations, invoices, documents, and disputes."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Shipment
            </button>
          )
        }
      />

      {/* Search & Segmented Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, supplier, B/L, container..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {['ALL', 'VERIFIED', 'DISCREPANCY DETECTED', 'REQUIRES REVIEW', 'UNVERIFIED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL'
                ? 'All'
                : st === 'DISCREPANCY DETECTED'
                ? 'Discrepancy'
                : st === 'REQUIRES REVIEW'
                ? 'Review'
                : st === 'VERIFIED'
                ? 'Verified'
                : 'Unverified'}
            </button>
          ))}
        </div>
      </div>

      {data.shipments.length === 0 ? (
        <EmptyState
          title="No shipments registered yet"
          description="Add your first import shipment with agreed freight charges, B/L reference, and supplier details to begin document reconciliation."
          actionLabel={canEdit ? 'Create First Shipment' : undefined}
          onAction={canEdit ? openNew : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Shipment Table */}
          <div className={`${selected ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-4">Supplier / Forwarder</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Agreed Freight</th>
                    <th className="py-2.5 px-4">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No shipments match your filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => onSelectShipment(s.id)}
                        className={`cursor-pointer transition-colors ${
                          selected?.id === s.id ? 'bg-[#F0FDFA]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">{s.referenceNumber}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{s.billOfLading || 'No B/L'}</div>
                        </td>
                        <td className="py-3 px-4 max-w-[210px]">
                          <div className="text-slate-900 truncate font-medium">{s.supplierName}</div>
                          <div className="text-[11px] text-slate-500 truncate">{s.freightForwarder || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          <div>{s.status}</div>
                          <div className="text-[11px] text-slate-500">{s.paymentStatus}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatMoney(s.agreedFreight, s.currency)}
                        </td>
                        <td className="py-3 px-4">
                          <VerificationStatusText outcome={s.verificationStatus} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Shipment Detail Drawer Panel */}
          {selected && (
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 h-fit">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-[11px] font-mono text-slate-500">{selected.referenceNumber}</p>
                  <h2 className="text-base font-semibold text-slate-900 font-display mt-0.5">
                    {selected.description || selected.supplierName}
                  </h2>
                  <div className="mt-1">
                    <VerificationStatusText outcome={selected.verificationStatus} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectShipment(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Close details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 py-3 border-b border-slate-100">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleVerify(selected.id)}
                      disabled={verifyingId === selected.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-3 h-3" />
                      {verifyingId === selected.id ? 'Verifying...' : 'Run Verification'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsNew(false);
                        setEditing({ ...selected });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(selected)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 py-4 text-xs border-b border-slate-100">
                <DetailItem label="Supplier" value={selected.supplierName} />
                <DetailItem label="Freight Forwarder" value={selected.freightForwarder || '—'} />
                <DetailItem label="Loading → Discharge" value={`${selected.portOfLoading || selected.originCountry} → ${selected.portOfDischarge || selected.destinationCountry}`} />
                <DetailItem label="Container" value={`${selected.containerType} · ${selected.containerNumber || '—'}`} />
                <DetailItem label="Bill of Lading" value={selected.billOfLading || '—'} mono />
                <DetailItem label="PO Reference" value={selected.purchaseOrderRef || '—'} mono />
                <DetailItem label="Agreed Freight" value={formatMoney(selected.agreedFreight, selected.currency)} mono />
                <DetailItem label="Other Agreed Costs" value={formatMoney(selected.otherAgreedCosts, selected.currency)} mono />
                <DetailItem label="Additional Charges" value={formatMoney(selected.additionalCharges, selected.currency)} mono />
                <DetailItem label="Payment Status" value={selected.paymentStatus} />
                <DetailItem label="Cargo Weight" value={selected.cargoWeightKg ? `${selected.cargoWeightKg.toLocaleString()} kg` : '—'} mono />
                <DetailItem label="Quantity" value={selected.quantity ? `${selected.quantity.toLocaleString()} units` : '—'} mono />
              </dl>

              <div className="py-4 space-y-4 text-xs">
                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Linked Documents ({linkedDocs.length})
                  </h3>
                  {linkedDocs.length === 0 ? (
                    <p className="text-slate-400">No documents attached yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {linkedDocs.map((d) => (
                        <li key={d.id} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate text-slate-800">{d.fileName}</span>
                          <span className="text-[11px] text-slate-500 shrink-0">{d.category}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Financial Records ({linkedRecords.length})
                  </h3>
                  {linkedRecords.length === 0 ? (
                    <p className="text-slate-400">No quotations or invoices linked yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {linkedRecords.map((r) => (
                        <li key={r.id} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate text-slate-800">
                            {r.referenceNumber} · {r.category}
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 shrink-0">
                            {formatMoney(r.totalAmount, r.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">
                    Verification Checks ({linkedResults.length}) · Disputes ({linkedDisputes.length})
                  </h3>
                  <p className="text-slate-500">
                    {linkedResults.filter((r) => r.outcome === 'DISCREPANCY DETECTED').length} discrepancy check(s),{' '}
                    {linkedResults.filter((r) => r.outcome === 'VERIFIED').length} verified check(s).
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Shipment Modal */}
      <Modal
        open={Boolean(editing)}
        title={isNew ? 'Create New Shipment' : `Edit Shipment ${editing?.referenceNumber ?? ''}`}
        subtitle="Agreed freight and ancillary costs serve as the baseline for deterministic invoice verification."
        onClose={() => setEditing(null)}
        maxWidth="max-w-3xl"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField label="Shipment Reference *" value={editing.referenceNumber ?? ''} onChange={(v) => setEditing({ ...editing, referenceNumber: v })} required />
              <TextField label="Bill of Lading No." value={editing.billOfLading ?? ''} onChange={(v) => setEditing({ ...editing, billOfLading: v })} />
              <TextField label="Purchase Order Ref" value={editing.purchaseOrderRef ?? ''} onChange={(v) => setEditing({ ...editing, purchaseOrderRef: v })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField label="Supplier Name *" value={editing.supplierName ?? ''} onChange={(v) => setEditing({ ...editing, supplierName: v })} required />
              <TextField label="Freight Forwarder" value={editing.freightForwarder ?? ''} onChange={(v) => setEditing({ ...editing, freightForwarder: v })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField label="Shipping Company / Carrier" value={editing.shippingCompany ?? ''} onChange={(v) => setEditing({ ...editing, shippingCompany: v })} />
              <TextField label="Commercial Invoice Ref" value={editing.commercialInvoiceRef ?? ''} onChange={(v) => setEditing({ ...editing, commercialInvoiceRef: v })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField label="Origin Country" value={editing.originCountry ?? ''} onChange={(v) => setEditing({ ...editing, originCountry: v })} />
              <TextField label="Destination Country" value={editing.destinationCountry ?? ''} onChange={(v) => setEditing({ ...editing, destinationCountry: v })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField label="Port of Loading" value={editing.portOfLoading ?? ''} onChange={(v) => setEditing({ ...editing, portOfLoading: v })} />
              <TextField label="Port of Discharge" value={editing.portOfDischarge ?? ''} onChange={(v) => setEditing({ ...editing, portOfDischarge: v })} />
            </div>
            <TextField label="Shipment Description" value={editing.description ?? ''} onChange={(v) => setEditing({ ...editing, description: v })} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <TextField label="Goods Category" value={editing.goodsCategory ?? ''} onChange={(v) => setEditing({ ...editing, goodsCategory: v })} />
              <TextField label="Quantity" type="number" value={String(editing.quantity ?? 0)} onChange={(v) => setEditing({ ...editing, quantity: Number(v) })} />
              <TextField label="Weight (kg)" type="number" value={String(editing.cargoWeightKg ?? 0)} onChange={(v) => setEditing({ ...editing, cargoWeightKg: Number(v) })} />
              <TextField label="Container Type" value={editing.containerType ?? ''} onChange={(v) => setEditing({ ...editing, containerType: v })} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <TextField label="Container No." value={editing.containerNumber ?? ''} onChange={(v) => setEditing({ ...editing, containerNumber: v })} />
              <TextField label="Shipment Date" type="date" value={editing.shipmentDate ?? ''} onChange={(v) => setEditing({ ...editing, shipmentDate: v })} />
              <TextField label="ETA" type="date" value={editing.expectedArrivalDate ?? ''} onChange={(v) => setEditing({ ...editing, expectedArrivalDate: v })} />
              <TextField label="Actual Arrival" type="date" value={editing.actualArrivalDate ?? ''} onChange={(v) => setEditing({ ...editing, actualArrivalDate: v })} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
                <select
                  value={editing.currency ?? 'USD'}
                  onChange={(e) => setEditing({ ...editing, currency: e.target.value as CurrencyCode })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <TextField label="Agreed Freight" value={editing.agreedFreight ?? '0.00'} onChange={(v) => setEditing({ ...editing, agreedFreight: v })} />
              <TextField label="Other Agreed Costs" value={editing.otherAgreedCosts ?? '0.00'} onChange={(v) => setEditing({ ...editing, otherAgreedCosts: v })} />
              <TextField label="Additional Charges" value={editing.additionalCharges ?? '0.00'} onChange={(v) => setEditing({ ...editing, additionalCharges: v })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Shipment Status</label>
                <select
                  value={editing.status ?? 'Planned'}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as ShipmentStatus })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
                <select
                  value={editing.paymentStatus ?? 'Unpaid'}
                  onChange={(e) => setEditing({ ...editing, paymentStatus: e.target.value as PaymentStatus })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {PAYMENT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] cursor-pointer disabled:opacity-60">
                {saving ? 'Saving...' : isNew ? 'Create Shipment' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Shipment"
        message={`Remove shipment ${deleteTarget?.referenceNumber ?? ''}? Linked records will remain in your evidence history until removed separately.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteShipment(id);
          if (selectedShipmentId === id) onSelectShipment(null);
        }}
      />
    </div>
  );
}

function DetailItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className={`text-slate-900 mt-0.5 break-words ${mono ? 'font-mono tabular-nums' : 'font-medium'}`}>{value}</dd>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  required,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
      />
    </div>
  );
}
