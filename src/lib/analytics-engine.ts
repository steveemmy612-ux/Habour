import Decimal from 'decimal.js';
import type { CurrencyCode, ExchangeRate } from '../types/harbourstone';
import type { WorkspaceSnapshot } from './workspace-service';
import { convertCurrency, toDecimal } from './financial-engine';

export interface DashboardMetrics {
  baseCurrency: CurrencyCode;
  totalShipments: number;
  totalTransactions: number;
  totalDeclaredCosts: string;
  totalVerifiedCosts: string;
  totalDisputedAmount: string;
  confirmedRecoveries: string;
  potentialDiscrepancies: string;
  unverifiedCharges: string;
  pendingInvestigations: number;
  resolvedDisputes: number;
  financialExposure: string;
  verificationCompletionRate: number;
  disputeResolutionRate: number;
  missingRateCount: number;
  monthlyTrends: Array<{ month: string; declared: number; verified: number; discrepancy: number }>;
  chargeCategoryBreakdown: Array<{ category: string; amount: number; count: number }>;
  currencyExposure: Array<{ currency: string; amount: number; convertedAmount: number | null }>;
  counterpartyMetrics: Array<{
    name: string;
    type: string;
    shipments: number;
    billedAmount: number;
    discrepancyCount: number;
    disputeCount: number;
  }>;
}

function convertToBase(
  amount: string,
  from: CurrencyCode,
  base: CurrencyCode,
  rates: ExchangeRate[],
  date?: string
): { value: Decimal; missing: boolean } {
  const res = convertCurrency(amount, from, base, rates, date);
  if (res.available && res.convertedAmount !== null) {
    return { value: toDecimal(res.convertedAmount), missing: false };
  }
  return { value: new Decimal(0), missing: true };
}

/**
 * Computes every KPI, chart series, and exposure figure directly from actual workspace records.
 * Uses decimal-safe Decimal.js math and never invents exchange rates.
 */
export function computeDashboardMetrics(
  data: WorkspaceSnapshot,
  filters?: { currency?: string; supplier?: string }
): DashboardMetrics {
  const baseCurrency = data.org.baseCurrency;
  const rates = data.exchangeRates;
  let missingRateCount = 0;

  const shipments = data.shipments.filter((s) => {
    if (filters?.currency && filters.currency !== 'ALL' && s.currency !== filters.currency) return false;
    if (filters?.supplier && filters.supplier !== 'ALL' && s.supplierName !== filters.supplier) return false;
    return true;
  });
  const shipmentIds = new Set(shipments.map((s) => s.id));

  const records = data.financialRecords.filter((r) => shipmentIds.has(r.shipmentId));
  const invoices = records.filter((r) => r.recordType === 'invoice');
  const discrepancies = data.discrepancies.filter((d) => shipmentIds.has(d.shipmentId));
  const disputes = data.disputes.filter((dsp) => shipmentIds.has(dsp.shipmentId));

  let totalDeclared = new Decimal(0);
  let totalVerified = new Decimal(0);
  let unverifiedCharges = new Decimal(0);

  const shipmentStatusMap = new Map(shipments.map((s) => [s.id, s.verificationStatus]));
  const monthMap = new Map<string, { declared: Decimal; verified: Decimal; discrepancy: Decimal }>();
  const categoryMap = new Map<string, { amount: Decimal; count: number }>();
  const currExposureMap = new Map<CurrencyCode, Decimal>();

  for (const inv of invoices) {
    const rawAmt = toDecimal(inv.totalAmount);
    currExposureMap.set(inv.currency, (currExposureMap.get(inv.currency) ?? new Decimal(0)).plus(rawAmt));

    const conv = convertToBase(inv.totalAmount, inv.currency, baseCurrency, rates, inv.issueDate);
    if (conv.missing) missingRateCount += 1;
    totalDeclared = totalDeclared.plus(conv.value);

    const status = shipmentStatusMap.get(inv.shipmentId);
    if (status === 'VERIFIED') {
      totalVerified = totalVerified.plus(conv.value);
    } else if (status === 'UNVERIFIED' || status === 'INSUFFICIENT EVIDENCE' || status === 'REQUIRES REVIEW') {
      unverifiedCharges = unverifiedCharges.plus(conv.value);
    }

    const monthKey = (inv.issueDate || inv.createdAt).slice(0, 7) || '2026-11';
    const bucket = monthMap.get(monthKey) ?? {
      declared: new Decimal(0),
      verified: new Decimal(0),
      discrepancy: new Decimal(0),
    };
    bucket.declared = bucket.declared.plus(conv.value);
    if (status === 'VERIFIED') bucket.verified = bucket.verified.plus(conv.value);
    monthMap.set(monthKey, bucket);

    if (!/commercial/i.test(inv.category)) {
      const cat = categoryMap.get(inv.category) ?? { amount: new Decimal(0), count: 0 };
      cat.amount = cat.amount.plus(conv.value);
      cat.count += 1;
      categoryMap.set(inv.category, cat);
    }
  }

  // Fallback: include shipment agreed freight for shipments with no invoices yet so declared exposure isn't blank
  for (const s of shipments) {
    const hasInvoice = invoices.some((i) => i.shipmentId === s.id);
    if (!hasInvoice) {
      const conv = convertToBase(s.agreedFreight, s.currency, baseCurrency, rates, s.shipmentDate);
      if (conv.missing) missingRateCount += 1;
      currExposureMap.set(s.currency, (currExposureMap.get(s.currency) ?? new Decimal(0)).plus(toDecimal(s.agreedFreight)));
      totalDeclared = totalDeclared.plus(conv.value);
      unverifiedCharges = unverifiedCharges.plus(conv.value);
    }
  }

  let potentialDiscrepancies = new Decimal(0);
  let openDiscrepancyExposure = new Decimal(0);
  let pendingInvestigations = 0;

  for (const d of discrepancies) {
    const diffAbs = toDecimal(d.difference).abs();
    const conv = convertToBase(diffAbs.toFixed(2), d.currency, baseCurrency, rates, d.createdAt.slice(0, 10));
    if (conv.missing) missingRateCount += 1;
    potentialDiscrepancies = potentialDiscrepancies.plus(conv.value);
    if (d.resolutionStatus === 'Open' || d.resolutionStatus === 'Under Investigation') {
      pendingInvestigations += 1;
      openDiscrepancyExposure = openDiscrepancyExposure.plus(conv.value);
    }
    const mKey = d.createdAt.slice(0, 7) || '2026-11';
    const b = monthMap.get(mKey) ?? { declared: new Decimal(0), verified: new Decimal(0), discrepancy: new Decimal(0) };
    b.discrepancy = b.discrepancy.plus(conv.value);
    monthMap.set(mKey, b);
  }

  let totalDisputed = new Decimal(0);
  let confirmedRecoveries = new Decimal(0);
  let openDisputedExposure = new Decimal(0);
  let resolvedDisputes = 0;

  for (const dsp of disputes) {
    const convDisp = convertToBase(dsp.disputedAmount, dsp.currency, baseCurrency, rates, dsp.submissionDate || dsp.createdAt.slice(0, 10));
    const convRec = convertToBase(dsp.recoveryAmount, dsp.currency, baseCurrency, rates, dsp.updatedAt.slice(0, 10));
    totalDisputed = totalDisputed.plus(convDisp.value);
    confirmedRecoveries = confirmedRecoveries.plus(convRec.value);
    if (dsp.status === 'Resolved' || dsp.status === 'Closed' || dsp.status === 'Partially Resolved') {
      resolvedDisputes += 1;
    } else if (dsp.status !== 'Rejected') {
      openDisputedExposure = openDisputedExposure.plus(convDisp.value);
    }
  }

  const completedCount = shipments.filter(
    (s) => s.verificationStatus === 'VERIFIED' || s.verificationStatus === 'DISCREPANCY DETECTED'
  ).length;
  const verificationCompletionRate =
    shipments.length > 0 ? Math.round((completedCount / shipments.length) * 100) : 0;
  const disputeResolutionRate =
    disputes.length > 0 ? Math.round((resolvedDisputes / disputes.length) * 100) : 0;

  const monthlyTrends = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, val]) => ({
      month,
      declared: Number(val.declared.toFixed(2)),
      verified: Number(val.verified.toFixed(2)),
      discrepancy: Number(val.discrepancy.toFixed(2)),
    }));

  const chargeCategoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, val]) => ({
      category,
      amount: Number(val.amount.toFixed(2)),
      count: val.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const currencyExposure = Array.from(currExposureMap.entries()).map(([currency, amt]) => {
    const fx = convertCurrency(amt.toFixed(2), currency, baseCurrency, rates);
    return {
      currency,
      amount: Number(amt.toFixed(2)),
      convertedAmount: fx.available && fx.convertedAmount !== null ? Number(fx.convertedAmount) : null,
    };
  });

  const counterpartyMetrics = data.counterparties.map((cp) => {
    const cpShipments = shipments.filter(
      (s) => s.supplierName === cp.name || s.freightForwarder === cp.name || s.shippingCompany === cp.name
    );
    const cpInvs = invoices.filter((i) => i.counterpartyName === cp.name);
    let billed = new Decimal(0);
    for (const inv of cpInvs) {
      billed = billed.plus(convertToBase(inv.totalAmount, inv.currency, baseCurrency, rates, inv.issueDate).value);
    }
    const cpShipIds = new Set(cpShipments.map((s) => s.id));
    const discCount = discrepancies.filter(
      (d) => cpShipIds.has(d.shipmentId) && invoices.some((i) => i.referenceNumber === d.invoiceRef && i.counterpartyName === cp.name)
    ).length;
    const dispCount = disputes.filter((d) => d.counterpartyName === cp.name).length;

    return {
      name: cp.name,
      type: cp.type,
      shipments: cpShipments.length,
      billedAmount: Number(billed.toFixed(2)),
      discrepancyCount: discCount,
      disputeCount: dispCount,
    };
  });

  return {
    baseCurrency,
    totalShipments: shipments.length,
    totalTransactions: records.length,
    totalDeclaredCosts: totalDeclared.toFixed(2),
    totalVerifiedCosts: totalVerified.toFixed(2),
    totalDisputedAmount: totalDisputed.toFixed(2),
    confirmedRecoveries: confirmedRecoveries.toFixed(2),
    potentialDiscrepancies: potentialDiscrepancies.toFixed(2),
    unverifiedCharges: unverifiedCharges.toFixed(2),
    pendingInvestigations,
    resolvedDisputes,
    financialExposure: openDiscrepancyExposure.plus(openDisputedExposure).toFixed(2),
    verificationCompletionRate,
    disputeResolutionRate,
    missingRateCount,
    monthlyTrends,
    chargeCategoryBreakdown,
    currencyExposure,
    counterpartyMetrics,
  };
}
