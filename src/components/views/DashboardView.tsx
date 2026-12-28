import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import type { NavSection } from '../../types/harbourstone';
import type { WorkspaceSnapshot } from '../../lib/workspace-service';
import type { DashboardMetrics } from '../../lib/analytics-engine';
import { formatCompactMoney, formatMoney } from '../../lib/financial-engine';
import { PageHeader, VerificationStatusText } from '../ui/StatusText';

interface DashboardViewProps {
  data: WorkspaceSnapshot;
  metrics: DashboardMetrics;
  onNavigate: (section: NavSection) => void;
  onSelectShipment: (shipmentId: string) => void;
}

export function DashboardView({
  data,
  metrics,
  onNavigate,
  onSelectShipment,
}: DashboardViewProps) {
  const ccy = metrics.baseCurrency;
  const openTasks = data.tasks.filter((t) => t.status !== 'Completed').slice(0, 5);
  const recentDocs = data.documents.slice(0, 5);
  const recentChecks = [...data.verificationResults]
    .sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))
    .slice(0, 6);

  return (
    <div>
      <PageHeader
        title="Financial Intelligence Overview"
        subtitle={`Reconciled live figures from ${metrics.totalShipments} monitored shipments and ${metrics.totalTransactions} financial records (${ccy} reporting basis).`}
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Document
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shipments')}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Shipments
            </button>
          </>
        }
      />

      {metrics.missingRateCount > 0 && (
        <div className="mb-5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center justify-between gap-4">
          <span>
            {metrics.missingRateCount} foreign-currency record(s) lack a recorded exchange rate to {ccy} and are excluded from base totals. HarbourStone never invents exchange rates.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add FX Rate
          </button>
        </div>
      )}

      {/* Primary KPI Grid — single elevation hairline cards, unboxed tabular numerals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Total Declared Import Costs"
          value={formatMoney(metrics.totalDeclaredCosts, ccy)}
          meta={`${metrics.totalShipments} shipments · ${metrics.totalTransactions} records`}
        />
        <KpiCard
          label="Total Verified Costs"
          value={formatMoney(metrics.totalVerifiedCosts, ccy)}
          meta={`Avg verification rate ${metrics.verificationCompletionRate}%`}
          accent="text-emerald-700"
        />
        <KpiCard
          label="Open Financial Exposure"
          value={formatMoney(metrics.financialExposure, ccy)}
          meta={`${metrics.pendingInvestigations} pending investigation(s)`}
          accent="text-red-700"
        />
        <KpiCard
          label="Confirmed Recoveries"
          value={formatMoney(metrics.confirmedRecoveries, ccy)}
          meta={`${metrics.resolvedDisputes} resolved dispute(s) · ${formatMoney(metrics.totalDisputedAmount, ccy)} total disputed`}
          accent="text-[#0F766E]"
        />
      </div>

      {/* Secondary KPI Strip — clean divider layout */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 mb-6">
        <div className="p-4">
          <p className="text-xs text-slate-500">Potential Discrepancies</p>
          <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {formatMoney(metrics.potentialDiscrepancies, ccy)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Unverified Charges</p>
          <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {formatMoney(metrics.unverifiedCharges, ccy)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Disputed Amounts (Active + Closed)</p>
          <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {formatMoney(metrics.totalDisputedAmount, ccy)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Dispute Resolution Rate</p>
          <p className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {metrics.disputeResolutionRate}%
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 font-display">Monthly Cost & Discrepancy Trend</h2>
              <p className="text-xs text-slate-500">Declared vs verified invoice totals and detected variances ({ccy})</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full Analytics <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {metrics.monthlyTrends.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
              No invoice records yet. Upload a document or add a shipment record to populate cost trends.
            </div>
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlyTrends} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => formatCompactMoney(v, ccy)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatMoney(Number(val ?? 0), ccy)}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                  />
                  <Bar dataKey="declared" name="Declared Costs" fill="#0B192C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="verified" name="Verified Costs" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="discrepancy" name="Discrepancies" fill="#B91C1C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 font-display">Outstanding Actions</h2>
              <p className="text-xs text-slate-500">Prioritized verification & dispute tasks</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All
            </button>
          </div>
          {openTasks.length === 0 ? (
            <p className="text-xs text-slate-400 my-auto text-center py-8">No open tasks pending.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {openTasks.map((task) => (
                <div key={task.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs font-medium text-slate-900 leading-snug">{task.title}</p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1">
                    <span className={task.priority === 'High' ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}>
                      {task.priority} priority
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{task.status}</span>
                    {task.dueDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Due {task.dueDate}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Shipment Activity & Recent Documents */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 font-display">Shipment Activity Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('shipments')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              All Shipments
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4">Lane</th>
                  <th className="py-2.5 px-4 text-right">Agreed Freight</th>
                  <th className="py-2.5 px-4">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.shipments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      No shipments recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.shipments.slice(0, 6).map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => {
                        onSelectShipment(s.id);
                        onNavigate('shipments');
                      }}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {s.referenceNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate">
                        {s.portOfLoading || s.originCountry} → {s.portOfDischarge || s.destinationCountry}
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

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 font-display">Recent Documents & Checks</h2>
            <button
              type="button"
              onClick={() => onNavigate('verification')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Verification Engine
            </button>
          </div>
          <div className="divide-y divide-slate-100 px-5">
            {recentDocs.length === 0 && recentChecks.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No documents processed yet.</p>
            ) : (
              recentDocs.map((doc) => (
                <div key={doc.id} className="py-3">
                  <p className="text-xs font-medium text-slate-900 truncate">{doc.fileName}</p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                    <span>{doc.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{doc.shipmentRef || 'Unlinked'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.reviewStatus}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  meta,
  accent,
}: {
  label: string;
  value: string;
  meta: string;
  accent?: string;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`text-2xl font-bold font-mono tabular-nums mt-2 tracking-tight ${accent ?? 'text-slate-900'}`}>
        {value}
      </p>
      <p className="text-[11px] text-slate-500 mt-1.5">{meta}</p>
    </div>
  );
}
