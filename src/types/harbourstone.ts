export type CurrencyCode = 'USD' | 'NGN' | 'EUR' | 'GBP' | 'CNY' | 'AED' | 'CAD' | 'ZAR';

export type UserRole =
  | 'business_owner'
  | 'administrator'
  | 'finance_manager'
  | 'procurement_manager'
  | 'verification_analyst'
  | 'read_only_viewer';

export const ROLE_LABELS: Record<UserRole, string> = {
  business_owner: 'Business Owner',
  administrator: 'Administrator',
  finance_manager: 'Finance Manager',
  procurement_manager: 'Procurement Manager',
  verification_analyst: 'Verification Analyst',
  read_only_viewer: 'Read-only Viewer',
};

export type VerificationOutcome =
  | 'VERIFIED'
  | 'DISCREPANCY DETECTED'
  | 'REQUIRES REVIEW'
  | 'INSUFFICIENT EVIDENCE'
  | 'UNVERIFIED';

export type ShipmentStatus =
  | 'Planned'
  | 'In Transit'
  | 'At Port'
  | 'Customs Clearance'
  | 'Delivered'
  | 'On Hold';

export type PaymentStatus =
  | 'Unpaid'
  | 'Partially Paid'
  | 'Paid'
  | 'On Hold (Disputed)';

export type DocumentCategory =
  | 'Freight quotation'
  | 'Freight invoice'
  | 'Commercial invoice'
  | 'Purchase order'
  | 'Shipping invoice'
  | 'Customs declaration'
  | 'Bill of Lading'
  | 'Packing list'
  | 'Insurance document'
  | 'Port charges'
  | 'Terminal handling invoice'
  | 'Clearing and forwarding invoice'
  | 'Demurrage invoice'
  | 'Detention invoice'
  | 'Warehouse invoice'
  | 'Bank payment confirmation'
  | 'Supplier agreement'
  | 'Shipping contract'
  | 'Other supporting document';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Freight quotation',
  'Freight invoice',
  'Commercial invoice',
  'Purchase order',
  'Shipping invoice',
  'Customs declaration',
  'Bill of Lading',
  'Packing list',
  'Insurance document',
  'Port charges',
  'Terminal handling invoice',
  'Clearing and forwarding invoice',
  'Demurrage invoice',
  'Detention invoice',
  'Warehouse invoice',
  'Bank payment confirmation',
  'Supplier agreement',
  'Shipping contract',
  'Other supporting document',
];

export type DisputeStatus =
  | 'Draft'
  | 'Under Review'
  | 'Ready for Submission'
  | 'Submitted'
  | 'Awaiting Response'
  | 'Under Negotiation'
  | 'Partially Resolved'
  | 'Resolved'
  | 'Rejected'
  | 'Closed';

export const DISPUTE_STATUSES: DisputeStatus[] = [
  'Draft',
  'Under Review',
  'Ready for Submission',
  'Submitted',
  'Awaiting Response',
  'Under Negotiation',
  'Partially Resolved',
  'Resolved',
  'Rejected',
  'Closed',
];

export type RecordType = 'quotation' | 'invoice' | 'purchase_order' | 'payment' | 'agreement';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  activeOrgId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Organisation {
  id: string;
  name: string;
  country: string;
  businessType: string;
  baseCurrency: CurrencyCode;
  supportedCurrencies: CurrencyCode[];
  isDemo: boolean;
  ownerUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgMember {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'invited' | 'suspended';
  orgId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Shipment {
  id: string;
  orgId: string;
  referenceNumber: string;
  customerName: string;
  supplierName: string;
  freightForwarder: string;
  shippingCompany: string;
  originCountry: string;
  destinationCountry: string;
  portOfLoading: string;
  portOfDischarge: string;
  description: string;
  goodsCategory: string;
  quantity: number;
  cargoWeightKg: number;
  containerType: string;
  containerNumber: string;
  billOfLading: string;
  commercialInvoiceRef: string;
  purchaseOrderRef: string;
  shipmentDate: string;
  expectedArrivalDate: string;
  actualArrivalDate: string;
  status: ShipmentStatus;
  currency: CurrencyCode;
  agreedFreight: string;
  otherAgreedCosts: string;
  additionalCharges: string;
  paymentStatus: PaymentStatus;
  verificationStatus: VerificationOutcome;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedField {
  key: string;
  label: string;
  value: string;
  confidence: 'High' | 'Medium' | 'Low' | 'Uncertain';
  pageNumber?: number;
  sourceExcerpt?: string;
  validationStatus: 'Pending' | 'Verified' | 'Corrected';
  correctedFrom?: string;
  correctedAt?: string;
}

export interface DocumentLineItem {
  id: string;
  description: string;
  category: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
  taxAmount: string;
  lineTotal: string;
  currency: CurrencyCode;
  pageNumber?: number;
  quotedMatch?: string;
  evidenceStatus?: 'Quoted' | 'Contracted' | 'Supported' | 'Unexplained' | 'Duplicate';
}

export interface TradeDocument {
  id: string;
  orgId: string;
  shipmentId: string;
  shipmentRef: string;
  fileName: string;
  fileFormat: string;
  fileSizeBytes: number;
  category: DocumentCategory;
  referenceNumber: string;
  counterpartyName: string;
  issueDate: string;
  currency: CurrencyCode;
  subtotal: string;
  taxAmount: string;
  totalAmount: string;
  reviewStatus: 'Pending Review' | 'Approved' | 'Needs Correction' | 'Flagged';
  extractionConfidence: 'High' | 'Medium' | 'Low' | 'Uncertain';
  extractedFields: ExtractedField[];
  lineItems: DocumentLineItem[];
  rawTextExcerpt: string;
  version: number;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialRecord {
  id: string;
  orgId: string;
  shipmentId: string;
  shipmentRef: string;
  documentId: string;
  recordType: RecordType;
  category: string;
  referenceNumber: string;
  counterpartyName: string;
  issueDate: string;
  currency: CurrencyCode;
  subtotal: string;
  taxAmount: string;
  discountAmount: string;
  totalAmount: string;
  lineItems: DocumentLineItem[];
  status: 'Active' | 'Paid' | 'Partially Paid' | 'Disputed' | 'Superseded';
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceRef {
  documentId?: string;
  documentName: string;
  referenceNumber?: string;
  pageNumber?: number;
  excerpt?: string;
}

export interface VerificationResult {
  id: string;
  orgId: string;
  shipmentId: string;
  shipmentRef: string;
  ruleCode: string;
  ruleName: string;
  chargeCategory: string;
  expectedAmount: string;
  actualAmount: string;
  difference: string;
  currency: CurrencyCode;
  outcome: VerificationOutcome;
  confidence: 'High' | 'Medium' | 'Low';
  explanation: string;
  missingInfo: string;
  evidenceRefs: EvidenceRef[];
  isDemo: boolean;
  checkedAt: string;
}

export interface Discrepancy {
  id: string;
  orgId: string;
  shipmentId: string;
  shipmentRef: string;
  invoiceRef: string;
  chargeCategory: string;
  expectedAmount: string;
  actualAmount: string;
  difference: string;
  currency: CurrencyCode;
  description: string;
  severity: 'High' | 'Medium' | 'Low';
  verificationStatus: VerificationOutcome;
  resolutionStatus:
    | 'Open'
    | 'Under Investigation'
    | 'Escalated to Dispute'
    | 'Accepted (Valid Charge)'
    | 'Resolved';
  assignedReviewer: string;
  notes: string;
  evidenceRefs: EvidenceRef[];
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeCase {
  id: string;
  orgId: string;
  discrepancyId: string;
  shipmentId: string;
  shipmentRef: string;
  invoiceRef: string;
  counterpartyName: string;
  disputedAmount: string;
  recoveryAmount: string;
  currency: CurrencyCode;
  reason: string;
  contractTerms: string;
  evidenceSummary: string;
  draftLetter: string;
  status: DisputeStatus;
  submissionDate: string;
  responseDeadline: string;
  counterpartyResponse: string;
  resolutionNotes: string;
  internalNotes: string;
  evidenceRefs: EvidenceRef[];
  approvedByHuman: boolean;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Counterparty {
  id: string;
  orgId: string;
  name: string;
  type: 'Supplier' | 'Freight Forwarder' | 'Shipping Company' | 'Clearing Agent' | 'Terminal Operator';
  country: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExchangeRate {
  id: string;
  orgId: string;
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  rate: string;
  rateDate: string;
  source: string;
  createdBy: string;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  orgId: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Completed';
  dueDate: string;
  assignedTo: string;
  relatedEntityType: string;
  relatedEntityId: string;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  orgId: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  relatedSection: string;
  relatedId: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export type NavSection =
  | 'dashboard'
  | 'shipments'
  | 'documents'
  | 'verification'
  | 'additional_charges'
  | 'discrepancies'
  | 'disputes'
  | 'evidence'
  | 'analytics'
  | 'counterparties'
  | 'tasks'
  | 'settings';
