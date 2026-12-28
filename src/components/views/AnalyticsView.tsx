import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import { computeDashboardMetrics } from '../../lib/analytics-engine';
import { formatCompactMoney, formatMoney } from '../../lib/financial-engine';
import { PageHeader } from '../ui/StatusText';

export function AnalyticsView({ data }: { data: WorkspaceSnapshot }) {
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');

  const suppliers = useMemo(
    () => Array.from(new Set(data.shipments.map((s) => s.supplierName))).sort(),
    [data.shipments]
  );
  const currencies = useMemo(
    () => Array.from(new Set(data.shipments.map((s) => s.currency))).sort(),
    [data.shipments]
  );

  const metrics = useMemo(
    () => computeDashboardMetrics(data, { currency: currencyFilter, supplier: supplierFilter }),
    [data, currencyFilter, supplierFilter]
  );
  const ccy = metrics.baseCurrency;

  return (
    <div>
      <PageHeader
        title="Financial Analytics & Exposure"
        subtitle="Distinguishes clearly between declared expenditure, verified costs, identified discrepancies, disputed amounts, and confirmed recovered funds."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="ALL">All Currencies</option>
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="ALL">All Suppliers</option>
              {suppliers.map((sup) => <option key={sup} value={sup}>{sup}</option>)}
            </select>
          </div>
        }
      />

      {/* Strict separation of financial stages */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 mb-6">
        <div className="p-5">
          <p className="text-xs text-slate-500">Potential Discrepancies (Identified)</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1.5">
            {formatMoney(metrics.potentialDiscrepancies, ccy)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Not confirmed savings</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Total Disputed Amounts</p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-700 mt-1.5">
            {formatMoney(metrics.totalDisputedAmount, ccy)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Challenged via formal cases</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Confirmed Financial Recoveries</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatMoney(metrics.confirmedRecoveries, ccy)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Verified credit notes / refunds</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Dispute Resolution Rate</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {metrics.disputeResolutionRate}%
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Resolved / total disputes</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-1">
            Freight & Additional Charges Breakdown
          </h2>
          <p className="text-xs text-slate-500 mb-4">Grouped by invoice category ({ccy})</p>
          {metrics.chargeCategoryBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400 py-14 text-center">No charge data recorded yet.</p>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.chargeCategoryBreakdown} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tickFormatter={(v) => formatCompactMoney(v, ccy)} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="category" dataKey="category" width={140} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip formatter={(val: unknown) => formatMoney(Number(val ?? 0), ccy)} />
                  <Bar dataKey="amount" name="Billed Total" fill="#0B192C" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 font-display mb-1">Currency Exposure</h2>
          <p className="text-xs text-slate-500 mb-4">Original billing currencies alongside recorded FX conversions to {ccy}</p>
          {metrics.currencyExposure.length === 0 ? (
            <p className="text-xs text-slate-400 py-14 text-center">No currency exposure data yet.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2">Currency</th>
                  <th className="py-2 text-right">Original Exposure</th>
                  <th className="py-2 text-right">Converted ({ccy})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.currencyExposure.map((row) => (
                  <tr key={row.currency}>
                    <td className="py-3 font-mono font-semibold text-slate-900">{row.currency}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-800">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-600">
                      {row.convertedAmount !== null
                        ? formatMoney(row.convertedAmount, ccy)
                        : 'Rate unavailable'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Counterparty Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900 font-display">Supplier & Freight Forwarder Comparison</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">Counterparty</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4 text-right">Shipments</th>
                <th className="py-2.5 px-4 text-right">Billed Total ({ccy})</th>
                <th className="py-2.5 px-4 text-right">Discrepancies</th>
                <th className="py-2.5 px-4 text-right">Disputes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {metrics.counterpartyMetrics.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No counterparties added yet.
                  </td>
                </tr>
              ) : (
                metrics.counterpartyMetrics.map((cp) => (
                  <tr key={cp.name}>
                    <td className="py-3 px-4 font-medium text-slate-900">{cp.name}</td>
                    <td className="py-3 px-4 text-slate-600">{cp.type}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{cp.shipments}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatMoney(cp.billedAmount, ccy)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{cp.discrepancyCount}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{cp.disputeCount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
