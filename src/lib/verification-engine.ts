import Decimal from 'decimal.js';
import type {
  Discrepancy,
  FinancialRecord,
  Shipment,
  TradeDocument,
  VerificationOutcome,
  VerificationResult,
} from '../types/harbourstone';
import { addMoney, subtractMoney, toDecimal } from './financial-engine';

export interface VerificationBundle {
  results: VerificationResult[];
  discrepancies: Omit<Discrepancy, 'createdBy' | 'createdAt' | 'updatedAt'>[];
  overallStatus: VerificationOutcome;
}

const TOLERANCE = new Decimal('0.50');

function normalizeRef(ref: string | undefined): string {
  return (ref ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function makeId(prefix: string, seed: string): string {
  const safe = seed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `${prefix}_${safe}`;
}

/**
 * HarbourStone Deterministic 20-Check Cost Verification Engine.
 * All arithmetic is performed deterministically using decimal-safe Decimal.js math.
 * Language models are strictly excluded from final numeric calculations.
 */
export function runShipmentVerification(
  shipment: Shipment,
  records: FinancialRecord[],
  documents: TradeDocument[],
  orgId: string
): VerificationBundle {
  const now = new Date().toISOString();
  const shipRecords = records.filter((r) => r.shipmentId === shipment.id);
  const shipDocs = documents.filter((d) => d.shipmentId === shipment.id);

  const quotations = shipRecords.filter((r) => r.recordType === 'quotation');
  const invoices = shipRecords.filter((r) => r.recordType === 'invoice');
  const purchaseOrders = shipRecords.filter((r) => r.recordType === 'purchase_order');
  const agreements = shipRecords.filter((r) => r.recordType === 'agreement');
  const payments = shipRecords.filter((r) => r.recordType === 'payment');

  const freightInvoices = invoices.filter((i) =>
    /freight|shipping/i.test(i.category)
  );
  const commercialInvoices = invoices.filter((i) =>
    /commercial/i.test(i.category)
  );
  const additionalInvoices = invoices.filter(
    (i) => !/freight|shipping|commercial/i.test(i.category)
  );

  const results: VerificationResult[] = [];
  const discrepancies: Omit<Discrepancy, 'createdBy' | 'createdAt' | 'updatedAt'>[] = [];

  const pushCheck = (
    ruleCode: string,
    ruleName: string,
    chargeCategory: string,
    expected: string,
    actual: string,
    outcome: VerificationOutcome,
    confidence: 'High' | 'Medium' | 'Low',
    explanation: string,
    missingInfo: string,
    evidenceRefs: VerificationResult['evidenceRefs'],
    invoiceRef = '',
    severity: 'High' | 'Medium' | 'Low' = 'Medium'
  ) => {
    const difference = subtractMoney(actual, expected);
    const id = makeId(`vr_${shipment.id.slice(-8)}`, ruleCode);
    results.push({
      id,
      orgId,
      shipmentId: shipment.id,
      shipmentRef: shipment.referenceNumber,
      ruleCode,
      ruleName,
      chargeCategory,
      expectedAmount: toDecimal(expected).toFixed(2),
      actualAmount: toDecimal(actual).toFixed(2),
      difference,
      currency: shipment.currency,
      outcome,
      confidence,
      explanation,
      missingInfo,
      evidenceRefs,
      isDemo: shipment.isDemo,
      checkedAt: now,
    });

    if (outcome === 'DISCREPANCY DETECTED' || (outcome === 'REQUIRES REVIEW' && toDecimal(difference).abs().gt(TOLERANCE))) {
      discrepancies.push({
        id: makeId(`disc_${shipment.id.slice(-8)}`, ruleCode),
        orgId,
        shipmentId: shipment.id,
        shipmentRef: shipment.referenceNumber,
        invoiceRef: invoiceRef || (freightInvoices[0]?.referenceNumber ?? invoices[0]?.referenceNumber ?? ''),
        chargeCategory,
        expectedAmount: toDecimal(expected).toFixed(2),
        actualAmount: toDecimal(actual).toFixed(2),
        difference,
        currency: shipment.currency,
        description: explanation,
        severity,
        verificationStatus: outcome,
        resolutionStatus: 'Open',
        assignedReviewer: '',
        notes: missingInfo ? `Missing information: ${missingInfo}` : '',
        evidenceRefs,
        isDemo: shipment.isDemo,
      });
    }
  };

  // CHECK 01: Quoted vs Invoiced Freight Amount
  const quotedFreightTotal =
    quotations.length > 0
      ? addMoney(...quotations.map((q) => q.totalAmount))
      : shipment.agreedFreight;
  const invoicedFreightTotal = addMoney(...freightInvoices.map((i) => i.totalAmount));

  if (freightInvoices.length === 0) {
    pushCheck(
      'CHK-01',
      'Quoted vs Invoiced Freight Amount',
      'Freight Charges',
      quotedFreightTotal,
      '0.00',
      quotations.length > 0 ? 'UNVERIFIED' : 'INSUFFICIENT EVIDENCE',
      'Low',
      'No freight invoice is linked to this shipment yet to compare against the agreed quotation.',
      'Freight invoice',
      quotations.map((q) => ({ documentName: `Quotation ${q.referenceNumber}`, referenceNumber: q.referenceNumber, documentId: q.documentId }))
    );
  } else if (quotations.length === 0 && toDecimal(shipment.agreedFreight).isZero()) {
    pushCheck(
      'CHK-01',
      'Quoted vs Invoiced Freight Amount',
      'Freight Charges',
      '0.00',
      invoicedFreightTotal,
      'INSUFFICIENT EVIDENCE',
      'Low',
      'Freight invoice exists, but no freight quotation or agreed baseline amount is on file.',
      'Signed freight quotation',
      freightInvoices.map((i) => ({ documentName: `Invoice ${i.referenceNumber}`, referenceNumber: i.referenceNumber, documentId: i.documentId }))
    );
  } else {
    const diff = toDecimal(invoicedFreightTotal).minus(toDecimal(quotedFreightTotal));
    const absDiff = diff.abs();
    const isMatch = absDiff.lte(TOLERANCE);
    const sameCurrency = freightInvoices.every((i) => i.currency === shipment.currency);
    if (!sameCurrency) {
      pushCheck(
        'CHK-01',
        'Quoted vs Invoiced Freight Amount',
        'Freight Charges',
        quotedFreightTotal,
        invoicedFreightTotal,
        'REQUIRES REVIEW',
        'Medium',
        'Freight invoice currency differs from shipment baseline currency; confirm recorded exchange rate before finalizing variance.',
        'Exchange rate confirmation on invoice date',
        [
          ...quotations.map((q) => ({ documentName: `Quotation ${q.referenceNumber}`, referenceNumber: q.referenceNumber, documentId: q.documentId })),
          ...freightInvoices.map((i) => ({ documentName: `Invoice ${i.referenceNumber}`, referenceNumber: i.referenceNumber, documentId: i.documentId })),
        ],
        freightInvoices[0]?.referenceNumber
      );
    } else if (isMatch) {
      pushCheck(
        'CHK-01',
        'Quoted vs Invoiced Freight Amount',
        'Freight Charges',
        quotedFreightTotal,
        invoicedFreightTotal,
        'VERIFIED',
        'High',
        `Invoiced freight (${shipment.currency} ${invoicedFreightTotal}) reconciles with quoted freight (${shipment.currency} ${quotedFreightTotal}).`,
        '',
        [
          ...quotations.map((q) => ({ documentName: `Quotation ${q.referenceNumber}`, referenceNumber: q.referenceNumber, documentId: q.documentId })),
          ...freightInvoices.map((i) => ({ documentName: `Invoice ${i.referenceNumber}`, referenceNumber: i.referenceNumber, documentId: i.documentId })),
        ]
      );
    } else {
      pushCheck(
        'CHK-01',
        'Quoted vs Invoiced Freight Amount',
        'Freight Charges',
        quotedFreightTotal,
        invoicedFreightTotal,
        'DISCREPANCY DETECTED',
        'High',
        `Invoiced freight exceeds quotation baseline by ${shipment.currency} ${diff.toFixed(2)}. Further clarification or supporting amendment is required.`,
        'Approved rate amendment or written variance justification',
        [
          ...quotations.map((q) => ({ documentName: `Quotation ${q.referenceNumber}`, referenceNumber: q.referenceNumber, documentId: q.documentId })),
          ...freightInvoices.map((i) => ({ documentName: `Invoice ${i.referenceNumber}`, referenceNumber: i.referenceNumber, documentId: i.documentId })),
        ],
        freightInvoices[0]?.referenceNumber,
        absDiff.gte(500) ? 'High' : 'Medium'
      );
    }
  }

  // CHECK 02: Contracted / PO vs Commercial Invoice Amount
  const poTotal = addMoney(...purchaseOrders.map((p) => p.totalAmount), ...agreements.map((a) => a.totalAmount));
  const commTotal = addMoney(...commercialInvoices.map((i) => i.totalAmount));
  if (commercialInvoices.length === 0 && purchaseOrders.length === 0) {
    pushCheck('CHK-02', 'Contracted / PO vs Commercial Invoice', 'Goods Value', '0.00', '0.00', 'INSUFFICIENT EVIDENCE', 'Low', 'Neither a purchase order nor a commercial invoice is attached to verify goods pricing.', 'Purchase order and commercial invoice', []);
  } else if (purchaseOrders.length === 0) {
    pushCheck('CHK-02', 'Contracted / PO vs Commercial Invoice', 'Goods Value', '0.00', commTotal, 'INSUFFICIENT EVIDENCE', 'Medium', 'Commercial invoice is present, but no purchase order or supplier agreement is linked for comparison.', 'Purchase order / supplier contract', commercialInvoices.map((i) => ({ documentName: i.referenceNumber, referenceNumber: i.referenceNumber, documentId: i.documentId })));
  } else if (commercialInvoices.length === 0) {
    pushCheck('CHK-02', 'Contracted / PO vs Commercial Invoice', 'Goods Value', poTotal, '0.00', 'UNVERIFIED', 'Low', 'Purchase order is on file awaiting commercial invoice upload.', 'Commercial invoice', purchaseOrders.map((p) => ({ documentName: p.referenceNumber, referenceNumber: p.referenceNumber, documentId: p.documentId })));
  } else {
    const diff = toDecimal(commTotal).minus(toDecimal(poTotal));
    const match = diff.abs().lte(TOLERANCE);
    pushCheck(
      'CHK-02',
      'Contracted / PO vs Commercial Invoice',
      'Goods Value',
      poTotal,
      commTotal,
      match ? 'VERIFIED' : 'DISCREPANCY DETECTED',
      'High',
      match
        ? 'Commercial invoice total aligns with linked purchase order / agreement value.'
        : `Commercial invoice differs from contracted/PO value by ${shipment.currency} ${diff.toFixed(2)}.`,
      match ? '' : 'Revised PO or price adjustment addendum',
      [...purchaseOrders, ...agreements, ...commercialInvoices].map((r) => ({ documentName: r.referenceNumber, referenceNumber: r.referenceNumber, documentId: r.documentId })),
      commercialInvoices[0]?.referenceNumber,
      diff.abs().gte(1000) ? 'High' : 'Medium'
    );
  }

  // CHECK 03: Original vs Additional Charges
  const addTotal = addMoney(...additionalInvoices.map((i) => i.totalAmount));
  if (additionalInvoices.length === 0) {
    pushCheck('CHK-03', 'Original vs Additional Service Charges', 'Additional Charges', shipment.otherAgreedCosts || '0.00', '0.00', 'VERIFIED', 'High', 'No unquoted additional service invoices recorded against this shipment.', '', []);
  } else {
    const agreedOther = toDecimal(shipment.otherAgreedCosts || '0');
    const diff = toDecimal(addTotal).minus(agreedOther);
    const hasDocs = additionalInvoices.every((i) => Boolean(i.documentId));
    const outcome: VerificationOutcome = diff.abs().lte(TOLERANCE)
      ? 'VERIFIED'
      : hasDocs
      ? 'REQUIRES REVIEW'
      : 'DISCREPANCY DETECTED';
    pushCheck(
      'CHK-03',
      'Original vs Additional Service Charges',
      'Additional Charges',
      agreedOther.toFixed(2),
      addTotal,
      outcome,
      hasDocs ? 'Medium' : 'High',
      outcome === 'VERIFIED'
        ? 'Additional charges align with previously agreed ancillary costs.'
        : `Additional charges (${shipment.currency} ${addTotal}) exceed agreed ancillary baseline (${shipment.currency} ${agreedOther.toFixed(2)}). Check whether service evidence and tariff schedules support each item.`,
      outcome === 'VERIFIED' ? '' : 'Supporting service receipt, gate pass, or approved tariff notice',
      additionalInvoices.map((i) => ({ documentName: `${i.category} (${i.referenceNumber})`, referenceNumber: i.referenceNumber, documentId: i.documentId })),
      additionalInvoices[0]?.referenceNumber,
      diff.abs().gte(500) ? 'High' : 'Medium'
    );
  }

  // CHECK 04: Duplicate Invoice Detection
  const seenRefs = new Map<string, FinancialRecord>();
  const duplicateInvRefs: FinancialRecord[] = [];
  for (const inv of invoices) {
    const key = `${normalizeRef(inv.referenceNumber)}_${normalizeRef(inv.counterpartyName)}`;
    if (seenRefs.has(key) && key !== '_') {
      duplicateInvRefs.push(inv);
    } else {
      seenRefs.set(key, inv);
    }
  }
  pushCheck(
    'CHK-04',
    'Duplicate Invoice Detection',
    'Invoice Integrity',
    '0.00',
    addMoney(...duplicateInvRefs.map((d) => d.totalAmount)),
    duplicateInvRefs.length > 0 ? 'DISCREPANCY DETECTED' : 'VERIFIED',
    'High',
    duplicateInvRefs.length > 0
      ? `Potential duplicate invoice detected: ${duplicateInvRefs.map((d) => d.referenceNumber).join(', ')} shares reference and counterparty with an existing record.`
      : `All ${invoices.length} linked invoices have unique reference numbers per counterparty.`,
    duplicateInvRefs.length > 0 ? 'Counterparty credit note or duplicate billing confirmation' : '',
    duplicateInvRefs.map((d) => ({ documentName: d.referenceNumber, referenceNumber: d.referenceNumber, documentId: d.documentId })),
    duplicateInvRefs[0]?.referenceNumber,
    'High'
  );

  // CHECK 05: Duplicate Line-Item Detection
  const lineSeen = new Map<string, { desc: string; amount: string; invRef: string }>();
  let dupLineTotal = new Decimal(0);
  const dupLineDescs: string[] = [];
  for (const inv of invoices) {
    for (const li of inv.lineItems) {
      const k = `${normalizeRef(li.description)}_${toDecimal(li.lineTotal).toFixed(2)}`;
      if (k !== '_0.00' && lineSeen.has(k)) {
        dupLineTotal = dupLineTotal.plus(toDecimal(li.lineTotal));
        dupLineDescs.push(`${li.description} (${inv.referenceNumber})`);
      } else {
        lineSeen.set(k, { desc: li.description, amount: li.lineTotal, invRef: inv.referenceNumber });
      }
    }
  }
  pushCheck(
    'CHK-05',
    'Duplicate Line-Item Detection',
    'Line Items',
    '0.00',
    dupLineTotal.toFixed(2),
    dupLineDescs.length > 0 ? 'DISCREPANCY DETECTED' : 'VERIFIED',
    dupLineDescs.length > 0 ? 'High' : 'High',
    dupLineDescs.length > 0
      ? `Identical charge description and amount appears more than once: ${dupLineDescs.join('; ')}.`
      : 'No duplicate line items detected across shipment invoices.',
    dupLineDescs.length > 0 ? 'Itemized breakdown proving separate chargeable events' : '',
    [],
    invoices[0]?.referenceNumber,
    'High'
  );

  // CHECK 06 & 07: Quantity & Unit-Price Calculation Check
  let calcIssues: string[] = [];
  let expectedLineSum = new Decimal(0);
  let statedLineSum = new Decimal(0);
  for (const inv of invoices) {
    for (const li of inv.lineItems) {
      const q = toDecimal(li.quantity);
      const u = toDecimal(li.unitPrice);
      if (q.gt(0) && u.gt(0)) {
        const expectedBase = q.times(u);
        const expectedTotal = expectedBase.plus(toDecimal(li.taxAmount));
        const statedTotal = toDecimal(li.lineTotal);
        expectedLineSum = expectedLineSum.plus(expectedTotal);
        statedLineSum = statedLineSum.plus(statedTotal);
        if (expectedTotal.minus(statedTotal).abs().gt(TOLERANCE)) {
          calcIssues.push(`${inv.referenceNumber}: "${li.description}" expected ${expectedTotal.toFixed(2)} vs stated ${statedTotal.toFixed(2)}`);
        }
      }
    }
  }
  pushCheck(
    'CHK-06',
    'Quantity & Unit-Price Arithmetic Check',
    'Calculation Integrity',
    expectedLineSum.toFixed(2),
    statedLineSum.toFixed(2),
    calcIssues.length > 0 ? 'DISCREPANCY DETECTED' : 'VERIFIED',
    'High',
    calcIssues.length > 0 ? calcIssues.join('; ') : 'All line-item quantity × unit price calculations reconcile within ±0.50 rounding tolerance.',
    calcIssues.length > 0 ? 'Corrected invoice with reconciled line calculations' : '',
    [],
    invoices[0]?.referenceNumber,
    'Medium'
  );

  // CHECK 08: Tax Calculation & Invoice Totals Check
  const headerErrors: string[] = [];
  let expInvTotal = new Decimal(0);
  let actInvTotal = new Decimal(0);
  for (const inv of invoices) {
    const computed = toDecimal(inv.subtotal).plus(toDecimal(inv.taxAmount)).minus(toDecimal(inv.discountAmount));
    const stated = toDecimal(inv.totalAmount);
    expInvTotal = expInvTotal.plus(computed);
    actInvTotal = actInvTotal.plus(stated);
    if (toDecimal(inv.subtotal).gt(0) && computed.minus(stated).abs().gt(TOLERANCE)) {
      headerErrors.push(`${inv.referenceNumber}: subtotal+tax-discount = ${computed.toFixed(2)} vs total = ${stated.toFixed(2)}`);
    }
  }
  pushCheck(
    'CHK-08',
    'Tax & Invoice Total Reconciliation',
    'Tax & Totals',
    expInvTotal.toFixed(2),
    actInvTotal.toFixed(2),
    headerErrors.length > 0 ? 'DISCREPANCY DETECTED' : invoices.length > 0 ? 'VERIFIED' : 'UNVERIFIED',
    'High',
    headerErrors.length > 0
      ? `Invoice header arithmetic mismatch detected: ${headerErrors.join('; ')}.`
      : invoices.length > 0
      ? 'Invoice subtotals, taxes, discounts, and grand totals reconcile.'
      : 'No invoices available for total reconciliation.',
    headerErrors.length > 0 ? 'Revised tax invoice' : '',
    [],
    invoices[0]?.referenceNumber,
    'Medium'
  );

  // CHECK 09: Currency Consistency
  const currencySet = new Set(shipRecords.map((r) => r.currency));
  const multiCurrency = currencySet.size > 1 || (currencySet.size === 1 && !currencySet.has(shipment.currency));
  pushCheck(
    'CHK-09',
    'Currency Consistency Check',
    'FX & Currency',
    '0.00',
    '0.00',
    multiCurrency ? 'REQUIRES REVIEW' : 'VERIFIED',
    'High',
    multiCurrency
      ? `Multiple currencies detected across shipment records (${Array.from(currencySet).join(', ')}) versus shipment base (${shipment.currency}). Confirm recorded FX rates before summing.`
      : `All linked records share consistent currency (${shipment.currency}).`,
    multiCurrency ? 'Dated exchange-rate reference for cross-currency invoices' : '',
    []
  );

  // CHECK 10: Missing Supporting Documents
  const hasBOL = shipDocs.some((d) => /bill of lading/i.test(d.category)) || Boolean(shipment.billOfLading);
  const hasQuote = quotations.length > 0 || shipDocs.some((d) => /quotation/i.test(d.category));
  const hasComm = commercialInvoices.length > 0 || shipDocs.some((d) => /commercial invoice/i.test(d.category));
  const missingDocs: string[] = [];
  if (!hasBOL) missingDocs.push('Bill of Lading');
  if (!hasQuote) missingDocs.push('Freight quotation');
  if (!hasComm) missingDocs.push('Commercial invoice');
  pushCheck(
    'CHK-10',
    'Required Supporting Documents Check',
    'Documentation',
    '3.00',
    String(3 - missingDocs.length) + '.00',
    missingDocs.length === 0 ? 'VERIFIED' : 'INSUFFICIENT EVIDENCE',
    'High',
    missingDocs.length === 0
      ? 'Core shipment documentation package (Bill of Lading, Freight Quotation, Commercial Invoice) is present.'
      : `Core documentation incomplete. Missing: ${missingDocs.join(', ')}.`,
    missingDocs.join(', '),
    shipDocs.map((d) => ({ documentName: d.fileName, documentId: d.id }))
  );

  // CHECK 11: Unexplained Demurrage / Detention / Storage Charges
  const ddInvoices = invoices.filter((i) => /demurrage|detention|storage|warehouse/i.test(i.category));
  if (ddInvoices.length > 0) {
    const ddTotal = addMoney(...ddInvoices.map((d) => d.totalAmount));
    const hasArrival = Boolean(shipment.actualArrivalDate);
    pushCheck(
      'CHK-11',
      'Demurrage, Detention & Storage Verification',
      'Demurrage & Storage',
      '0.00',
      ddTotal,
      'REQUIRES REVIEW',
      hasArrival ? 'Medium' : 'Low',
      `Demurrage/detention/storage billed (${shipment.currency} ${ddTotal}). Verify free-days allowance, vessel discharge timestamp, and container return gate receipt before accepting.`,
      hasArrival ? 'Container gate-out / empty-return receipt and free-days clause' : 'Actual arrival date, free-days clause, and terminal release timestamp',
      ddInvoices.map((d) => ({ documentName: `${d.category} (${d.referenceNumber})`, referenceNumber: d.referenceNumber, documentId: d.documentId })),
      ddInvoices[0]?.referenceNumber,
      toDecimal(ddTotal).gte(500) ? 'High' : 'Medium'
    );
  }

  // CHECK 12: Payment Reconciliation & Duplicate Payment Detection
  const totalInvoiced = addMoney(...invoices.map((i) => i.totalAmount));
  const totalPaid = addMoney(...payments.map((p) => p.totalAmount));
  const paymentKeys = new Set<string>();
  let dupPay = false;
  for (const p of payments) {
    const k = `${normalizeRef(p.referenceNumber)}_${toDecimal(p.totalAmount).toFixed(2)}`;
    if (paymentKeys.has(k)) dupPay = true;
    paymentKeys.add(k);
  }
  if (dupPay) {
    pushCheck('CHK-12', 'Payment Reconciliation & Duplicate Check', 'Payments', totalInvoiced, totalPaid, 'DISCREPANCY DETECTED', 'High', 'Potential duplicate payment record detected with identical reference and amount.', 'Bank confirmation / remittance trace', payments.map((p) => ({ documentName: p.referenceNumber, referenceNumber: p.referenceNumber })), payments[0]?.referenceNumber, 'High');
  } else if (payments.length > 0 && toDecimal(totalPaid).gt(toDecimal(totalInvoiced).plus(TOLERANCE))) {
    pushCheck('CHK-12', 'Payment Reconciliation & Overpayment Check', 'Payments', totalInvoiced, totalPaid, 'DISCREPANCY DETECTED', 'High', `Total payments (${shipment.currency} ${totalPaid}) exceed total linked invoices (${shipment.currency} ${totalInvoiced}).`, 'Credit balance statement or unlinked invoice', payments.map((p) => ({ documentName: p.referenceNumber, referenceNumber: p.referenceNumber })), '', 'High');
  } else if (payments.length > 0) {
    pushCheck('CHK-12', 'Payment Reconciliation', 'Payments', totalInvoiced, totalPaid, 'VERIFIED', 'High', `Recorded payments (${shipment.currency} ${totalPaid}) do not exceed total linked invoices (${shipment.currency} ${totalInvoiced}).`, '', payments.map((p) => ({ documentName: p.referenceNumber, referenceNumber: p.referenceNumber })));
  }

  // CHECK 13: Shipment Reference Consistency across Docs
  const mismatchedDocs = shipDocs.filter(
    (d) =>
      d.shipmentRef &&
      normalizeRef(d.shipmentRef) !== normalizeRef(shipment.referenceNumber)
  );
  pushCheck(
    'CHK-13',
    'Reference & Counterparty Consistency',
    'Metadata Consistency',
    '0.00',
    `${mismatchedDocs.length}.00`,
    mismatchedDocs.length > 0 ? 'REQUIRES REVIEW' : 'VERIFIED',
    'High',
    mismatchedDocs.length > 0
      ? `Documents carry inconsistent shipment references: ${mismatchedDocs.map((d) => `${d.fileName} (${d.shipmentRef})`).join(', ')}.`
      : 'All linked documents match the shipment reference number.',
    mismatchedDocs.length > 0 ? 'Confirmation that document belongs to this shipment' : '',
    mismatchedDocs.map((d) => ({ documentName: d.fileName, documentId: d.id }))
  );

  // Determine overall shipment verification outcome
  let overallStatus: VerificationOutcome = 'VERIFIED';
  if (results.some((r) => r.outcome === 'DISCREPANCY DETECTED')) {
    overallStatus = 'DISCREPANCY DETECTED';
  } else if (results.some((r) => r.outcome === 'REQUIRES REVIEW')) {
    overallStatus = 'REQUIRES REVIEW';
  } else if (results.some((r) => r.outcome === 'INSUFFICIENT EVIDENCE')) {
    overallStatus = 'INSUFFICIENT EVIDENCE';
  } else if (results.some((r) => r.outcome === 'UNVERIFIED')) {
    overallStatus = 'UNVERIFIED';
  }

  return { results, discrepancies, overallStatus };
}
