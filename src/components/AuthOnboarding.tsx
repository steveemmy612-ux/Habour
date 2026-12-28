import React, { useState } from 'react';
import { ArrowRight, Check, FileSearch, Scale, ShieldCheck } from 'lucide-react';
import type { CurrencyCode } from '../types/harbourstone';
import { downloadSourceArchive } from '../lib/download-source';

const PORT_HERO = '/src/assets/images/harbourstone_port_hero_1798438451082.jpg';

interface AuthOnboardingProps {
  mode: 'unauthenticated' | 'setup_org';
  userEmail?: string;
  busy?: boolean;
  error?: string | null;
  onGoogleSignIn: () => void;
  onPreviewDemo: () => void;
  onStartDemoWorkspace: () => void;
  onCreateLiveWorkspace: (input: {
    name: string;
    country: string;
    businessType: string;
    baseCurrency: CurrencyCode;
    supportedCurrencies: CurrencyCode[];
  }) => void;
  initialShowLiveForm?: boolean;
  onCancel?: () => void;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'NGN', 'EUR', 'GBP', 'CNY', 'AED', 'CAD', 'ZAR'];

export function AuthOnboarding({
  mode,
  userEmail,
  busy,
  error,
  onGoogleSignIn,
  onPreviewDemo,
  onStartDemoWorkspace,
  onCreateLiveWorkspace,
  initialShowLiveForm = false,
  onCancel,
}: AuthOnboardingProps) {
  const [showLiveForm, setShowLiveForm] = useState(initialShowLiveForm);
  const [name, setName] = useState('');
  const [country, setCountry] = useState('Nigeria');
  const [businessType, setBusinessType] = useState('Wholesale Importer');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('USD');
  const [supportedCurrencies, setSupportedCurrencies] = useState<CurrencyCode[]>(['USD', 'NGN', 'EUR', 'GBP']);

  const toggleCurrency = (c: CurrencyCode) => {
    if (c === baseCurrency) return;
    setSupportedCurrencies((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreateLiveWorkspace({ name, country, businessType, baseCurrency, supportedCurrencies });
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] flex flex-col">
      {/* Top Bar Contract: Single wordmark — 4 concise links — 1 primary action */}
      <header className="flex items-center justify-between gap-8 px-6 lg:px-10 py-4 bg-white border-b border-slate-200">
        <span className="text-lg font-bold tracking-tight text-[#0B192C] font-display whitespace-nowrap shrink-0">
          HarbourStone
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#workflow" className="hover:text-[#0B192C] transition-colors whitespace-nowrap shrink-0">
            Verification Flow
          </a>
          <a href="#capabilities" className="hover:text-[#0B192C] transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#evidence" className="hover:text-[#0B192C] transition-colors whitespace-nowrap shrink-0">
            Evidence Chain
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          {mode === 'unauthenticated' ? (
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Sign In
            </button>
          ) : (
            <span className="text-xs text-slate-600 whitespace-nowrap">{userEmail}</span>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left column: Value prop or Workspace setup */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            {mode === 'unauthenticated' ? (
              <>
                <p className="text-xs font-semibold text-[#0F766E] mb-3">
                  Import Cost Verification · Trade Document Intelligence
                </p>
                <h1 className="text-3xl lg:text-5xl font-bold text-[#0B192C] font-display tracking-tight leading-[1.1] text-balance">
                  Verify every freight invoice before you pay it.
                </h1>
                <p className="text-base text-slate-600 mt-5 leading-relaxed max-w-xl">
                  HarbourStone reconciles freight quotations, commercial invoices, terminal charges, and Bills of Lading into one auditable workspace—helping importers establish what is supported, what differs, and what needs evidence-backed clarification.
                </p>

                {error && (
                  <div className="mt-5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 mt-8">
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132842] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Signing in...' : 'Sign in with Google'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onPreviewDemo}
                    className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Explore Demo Workspace
                  </button>
                </div>
                <p className="text-xs text-slate-500 mt-3">
                  Demo mode uses clearly labeled sample records. Sign in to save your own isolated organisation workspace.
                </p>
              </>
            ) : !showLiveForm ? (
              <>
                <p className="text-xs font-semibold text-[#0F766E] mb-3">
                  Welcome to HarbourStone
                </p>
                <h1 className="text-3xl font-bold text-[#0B192C] font-display tracking-tight leading-tight text-balance">
                  Choose how to initialize your workspace.
                </h1>
                <p className="text-sm text-slate-600 mt-3 leading-relaxed max-w-lg">
                  Demonstration records are strictly isolated from live business finances. Start with a reconciled sample importer portfolio or set up your company's clean workspace.
                </p>

                {error && (
                  <div className="mt-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-7">
                  <button
                    type="button"
                    onClick={onStartDemoWorkspace}
                    disabled={busy}
                    className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-[#0F766E] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <p className="text-xs font-semibold text-amber-700">Labeled Demo Data</p>
                    <h3 className="text-base font-semibold text-slate-900 font-display mt-1">
                      Explore Sample Workspace
                    </h3>
                    <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                      5 shipments, invoices, quotations, demurrage docs, deterministic checks, and draft disputes ready to inspect or delete.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLiveForm(true)}
                    disabled={busy}
                    className="text-left p-5 bg-[#0B192C] text-white border border-[#0B192C] rounded-xl hover:bg-[#132842] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <p className="text-xs font-semibold text-teal-300">Clean Production Org</p>
                    <h3 className="text-base font-semibold font-display mt-1">
                      Onboard Your Business
                    </h3>
                    <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                      Configure your business profile, base currency, and supported trade currencies with zero sample data.
                    </p>
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-slate-900 font-display">
                    Set up your live workspace
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (onCancel && initialShowLiveForm) {
                        onCancel();
                      } else {
                        setShowLiveForm(false);
                      }
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {onCancel && initialShowLiveForm ? 'Cancel' : 'Back'}
                  </button>
                </div>
                {error && (
                  <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                    {error}
                  </div>
                )}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Crestline Trading Co. Ltd."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                      <input
                        required
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Business Type</label>
                      <input
                        value={businessType}
                        onChange={(e) => setBusinessType(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Base Reporting Currency</label>
                    <select
                      value={baseCurrency}
                      onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Operating Currencies</label>
                    <div className="flex flex-wrap gap-2">
                      {CURRENCIES.map((c) => {
                        const active = c === baseCurrency || supportedCurrencies.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => toggleCurrency(c)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#0B192C] text-white border-[#0B192C]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                            {c}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !name.trim()}
                    className="w-full py-2.5 text-sm font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0D9488] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Creating workspace...' : 'Initialize Live Workspace'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right column: Full-height port terminal image with measured scrim */}
          <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 min-h-[340px] bg-[#0B192C]">
            <img
              src={PORT_HERO}
              alt="Deep-sea international container shipping terminal at dawn"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07111E]/90 via-[#07111E]/35 to-transparent flex flex-col justify-end p-7">
              <p className="text-xs font-semibold text-teal-300">Audit-Grade Traceability</p>
              <p className="text-lg font-semibold text-white font-display mt-1 max-w-md leading-snug">
                Shipment → Documents → Extracted Data → Deterministic Check → Discrepancy → Dispute → Recovery
              </p>
            </div>
          </div>
        </div>

        {/* Full-width workflow strip below hero split */}
        <section id="workflow" className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12 pt-10 border-t border-slate-200">
          <div id="capabilities">
            <FileSearch className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 font-display">01. Document Intelligence</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Parse PDFs, scanned invoices, images, Excel sheets, and CSVs into structured line items with source page references and human correction history.
            </p>
          </div>
          <div>
            <Scale className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 font-display">02. Deterministic Verification</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Separate decimal-safe arithmetic checks compare quotations, invoices, duplicates, taxes, and demurrage without relying on an LLM for final math.
            </p>
          </div>
          <div id="evidence">
            <ShieldCheck className="w-5 h-5 text-[#0F766E] mb-3" />
            <h3 className="text-sm font-semibold text-slate-900 font-display">03. Evidence-Backed Disputes</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Escalate verified discrepancies into tracked cases with draft letters, counterparty response logs, and human-approved recovery accounting.
            </p>
          </div>
        </section>
      </main>
      <footer className="border-t border-slate-200 bg-white px-6 lg:px-10 py-4 flex items-center justify-between gap-4 text-xs text-slate-500">
        <span>HarbourStone · Import Cost Verification & Dispute Management</span>
        <button
          type="button"
          onClick={() => {
            downloadSourceArchive().catch((err) => {
              console.error('Download failed:', err);
            });
          }}
          className="font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Download Source (.zip)
        </button>
      </footer>
    </div>
  );
}
