import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import * as XLSX from 'xlsx';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client using the Interactions API (gemini-helium)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '18mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'HarbourStone API' });
});

// Download complete source code archive for Netlify / external deployment
app.get('/api/download-source', (_req: Request, res: Response) => {
  const archivePath = path.resolve(__dirname, 'public', 'harbourstone-source.zip');
  if (!fs.existsSync(archivePath)) {
    res.status(404).json({ error: 'Source archive is not available.' });
    return;
  }
  res.download(archivePath, 'harbourstone-source.zip');
});

// Spreadsheet parsing endpoint (Excel .xlsx/.xls & .csv)
const ParseSpreadsheetSchema = z.object({
  fileName: z.string().min(1).max(240),
  base64Data: z.string().min(1).max(24_000_000),
});

app.post('/api/documents/parse-spreadsheet', (req: Request, res: Response) => {
  const parsed = ParseSpreadsheetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid spreadsheet upload payload.' });
    return;
  }

  try {
    const buffer = Buffer.from(parsed.data.base64Data, 'base64');
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheets: Array<{ name: string; rowCount: number; text: string }> = [];

    for (const sheetName of workbook.SheetNames.slice(0, 5)) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      const rows = csv.split('\n').filter((line) => line.trim().length > 0);
      sheets.push({
        name: sheetName,
        rowCount: rows.length,
        text: rows.slice(0, 200).join('\n'),
      });
    }

    const combinedText = sheets
      .map((s) => `=== Sheet: ${s.name} (${s.rowCount} rows) ===\n${s.text}`)
      .join('\n\n')
      .slice(0, 12000);

    res.json({
      fileName: parsed.data.fileName,
      sheetCount: workbook.SheetNames.length,
      text: combinedText,
    });
  } catch (error) {
    console.error('Spreadsheet parsing error:', error);
    res.status(422).json({ error: 'Unable to parse spreadsheet file. Verify it is a valid XLSX, XLS, or CSV file.' });
  }
});

// AI Document Extraction endpoint (never invents missing values, marks uncertain fields explicitly)
const ExtractDocSchema = z.object({
  fileName: z.string().min(1).max(240),
  mimeType: z.string().min(1).max(120),
  base64Data: z.string().max(20_000_000).optional(),
  extractedText: z.string().max(20000).optional(),
});

app.post('/api/ai/extract-document', async (req: Request, res: Response) => {
  const parsed = ExtractDocSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document extraction payload.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI document extraction is not configured on the server yet. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const { fileName, mimeType, base64Data, extractedText } = parsed.data;
    const isBinaryDoc =
      base64Data &&
      (mimeType.startsWith('image/') || mimeType === 'application/pdf');

    const prompt = `Analyze this international trade / import document ("${fileName}") and extract structured financial and commercial information strictly from what appears in the document.
RULES:
- NEVER invent, guess, or fabricate missing values. If a value is missing, illegible, or ambiguous, leave the string empty "" and set confidence to "Uncertain".
- Preserve the original currency code (e.g., USD, EUR, GBP, NGN, CNY, AED).
- Extract monetary values as plain decimal strings (e.g. "6400.00").
- Classify category into one of: Freight quotation, Freight invoice, Commercial invoice, Purchase order, Shipping invoice, Customs declaration, Bill of Lading, Packing list, Insurance document, Port charges, Terminal handling invoice, Clearing and forwarding invoice, Demurrage invoice, Detention invoice, Warehouse invoice, Bank payment confirmation, Supplier agreement, Shipping contract, Other supporting document.
- Record pageNumber (1-based) and short sourceExcerpt for each field when visible.
- Provide a brief rawTextExcerpt summarizing key lines found verbatim.`;

    const inputContent = isBinaryDoc
      ? [
          {
            type: mimeType === 'application/pdf' ? ('document' as const) : ('image' as const),
            mime_type: mimeType,
            data: base64Data,
          },
          { type: 'text' as const, text: prompt },
        ]
      : `${prompt}\n\nDocument text content:\n${extractedText || '(No text content extracted)'}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputContent,
      system_instruction:
        'You are a precision trade finance document parser for HarbourStone. Return strictly grounded JSON matching the requested schema. Never invent values.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            category: { type: 'string' },
            referenceNumber: { type: 'string' },
            shipmentRef: { type: 'string' },
            counterpartyName: { type: 'string' },
            issueDate: { type: 'string' },
            currency: { type: 'string' },
            subtotal: { type: 'string' },
            taxAmount: { type: 'string' },
            totalAmount: { type: 'string' },
            extractionConfidence: { type: 'string', enum: ['High', 'Medium', 'Low', 'Uncertain'] },
            rawTextExcerpt: { type: 'string' },
            extractedFields: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  label: { type: 'string' },
                  value: { type: 'string' },
                  confidence: { type: 'string', enum: ['High', 'Medium', 'Low', 'Uncertain'] },
                  pageNumber: { type: 'integer' },
                  sourceExcerpt: { type: 'string' },
                },
                required: ['key', 'label', 'value', 'confidence'],
              },
            },
            lineItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  description: { type: 'string' },
                  category: { type: 'string' },
                  quantity: { type: 'string' },
                  unitPrice: { type: 'string' },
                  taxRate: { type: 'string' },
                  taxAmount: { type: 'string' },
                  lineTotal: { type: 'string' },
                  pageNumber: { type: 'integer' },
                },
                required: ['description', 'lineTotal'],
              },
            },
          },
          required: ['category', 'extractionConfidence', 'extractedFields', 'lineItems'],
        },
      },
    });

    const jsonStr = interaction.output_text?.trim();
    if (!jsonStr) {
      res.status(502).json({ error: 'Empty response from document extraction model.' });
      return;
    }

    const result = JSON.parse(jsonStr);
    res.json({ extraction: result });
  } catch (error) {
    console.error('AI extract-document error:', error);
    res.status(500).json({ error: 'Document extraction failed. Please check the file format and try again.' });
  }
});

// AI Verification Explanation (qualitative analysis ONLY; math comes from deterministic engine)
const ExplainVerificationSchema = z.object({
  shipmentRef: z.string().max(80),
  currency: z.string().max(8),
  findings: z.array(
    z.object({
      ruleName: z.string(),
      outcome: z.string(),
      expectedAmount: z.string(),
      actualAmount: z.string(),
      difference: z.string(),
      explanation: z.string(),
      missingInfo: z.string().optional(),
    })
  ).max(30),
});

app.post('/api/ai/explain-verification', async (req: Request, res: Response) => {
  const parsed = ExplainVerificationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification explanation payload.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI verification briefing is not configured on the server yet. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const prompt = `Provide a concise, neutral, executive verification briefing for shipment ${parsed.data.shipmentRef} (${parsed.data.currency}).
Deterministic verification findings (treat these numbers as exact facts — DO NOT recalculate or alter any number):
${JSON.stringify(parsed.data.findings, null, 2)}

Structure your briefing into:
1. Summary of Supported vs Questionable Charges
2. Evidence Gaps Requiring Follow-Up
3. Recommended Next Actions (prioritized, practical)

Strict rule: Never accuse any counterparty of fraud or wrongdoing. Frame inconsistencies objectively as items requiring documentary verification or clarification.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are a senior trade finance analyst for HarbourStone. Never invent figures, never recalculate totals, and never label discrepancies as fraud.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    res.json({ briefing: interaction.output_text ?? '' });
  } catch (error) {
    console.error('AI explain-verification error:', error);
    res.status(500).json({ error: 'Unable to generate verification briefing right now.' });
  }
});

// AI Dispute Assistant (always returns draft for human review, grounded strictly in supplied evidence)
const DisputeDraftSchema = z.object({
  mode: z.enum(['letter', 'email', 'questions', 'response_summary']),
  shipmentRef: z.string().max(80),
  invoiceRef: z.string().max(80),
  counterpartyName: z.string().max(160),
  currency: z.string().max(8),
  disputedAmount: z.string().max(32),
  reason: z.string().max(2000),
  contractTerms: z.string().max(2000).optional(),
  evidenceList: z.array(z.string().max(300)).max(20).optional(),
  counterpartyResponse: z.string().max(4000).optional(),
});

app.post('/api/ai/dispute-draft', async (req: Request, res: Response) => {
  const parsed = DisputeDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dispute assistant payload.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI dispute assistant is not configured on the server yet. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const d = parsed.data;
    const taskPromptMap = {
      letter: 'Draft a formal, firm, professional dispute & credit-note request letter. Clearly label it as DRAFT — PENDING HUMAN APPROVAL.',
      email: 'Draft a concise, courteous, evidence-backed commercial email requesting clarification and revised billing.',
      questions: 'Generate 6 specific, evidence-focused questions to send to the freight forwarder or supplier to establish whether the disputed charge is valid.',
      response_summary: 'Summarize the counterparty response objectively, listing what they accepted, what remains unresolved, what evidence they still owe, and recommended next steps.',
    };

    const prompt = `${taskPromptMap[d.mode]}

Supplied Verified Case Facts (ONLY cite facts listed here; NEVER invent contract clauses, dates, document numbers, or conversations):
- Shipment Reference: ${d.shipmentRef}
- Invoice Reference: ${d.invoiceRef}
- Counterparty: ${d.counterpartyName}
- Disputed Amount: ${d.currency} ${d.disputedAmount}
- Discrepancy Reason: ${d.reason}
- Contractual / Quotation Terms on File: ${d.contractTerms || 'None supplied — note this evidence gap explicitly.'}
- Supporting Evidence References: ${(d.evidenceList && d.evidenceList.length > 0) ? d.evidenceList.join('; ') : 'None attached yet.'}
${d.counterpartyResponse ? `- Counterparty Response Text: ${d.counterpartyResponse}` : ''}

Never accuse the counterparty of fraud or intentional overcharging.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are the HarbourStone dispute drafting assistant. Produce calm, commercially professional drafts strictly grounded in supplied facts. Mark every communication as a draft requiring human review.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    res.json({ draft: interaction.output_text ?? '' });
  } catch (error) {
    console.error('AI dispute-draft error:', error);
    res.status(500).json({ error: 'Unable to generate dispute draft right now.' });
  }
});

// Mount Vite in dev or static dist in production
async function startServer() {
  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HarbourStone server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HarbourStone server:', err);
  process.exit(1);
});
