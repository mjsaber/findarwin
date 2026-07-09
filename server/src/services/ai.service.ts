import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { getAiProvider } from './ai.provider';

// Prompt template paths
const CATEGORIZE_PROMPT_PATH = join(__dirname, '../../prompts/categorize.txt');
const RECURRING_PROMPT_PATH = join(__dirname, '../../prompts/recurring.txt');
const PROPERTY_ANALYZE_PROMPT_PATH = join(__dirname, '../../prompts/property-analyze.txt');

// Fixed category list
const CATEGORIES = [
  'Groceries',
  'Dining',
  'Transportation',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Healthcare',
  'Travel',
  'Income',
  'Transfer',
  'Investment',
  'Other',
] as const;

type Category = (typeof CATEGORIES)[number];

interface TransactionInput {
  id: string;
  description: string;
  amount: number;
}

interface CategoryResult {
  id: string;
  category: Category;
  confidence: number;
}

type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

interface RecurringResult {
  id: string;
  merchantPattern: string;
  frequency: Frequency;
  confidence: number;
}

/**
 * Check if AI service is available
 */
export function isAIEnabled(): boolean {
  return getAiProvider() !== null;
}

/**
 * Robustly recover a JSON array from an LLM response. Strips code fences; if a
 * direct parse fails or yields a non-array (e.g. the model wrapped it in an
 * object or added prose), falls back to the first bracketed [...] span. Returns
 * null when no array can be recovered — callers then skip rather than throw, so
 * a single malformed batch can't crash the request.
 */
export function parseJsonArrayResponse(text: string): unknown[] | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();

  const tryParse = (s: string): unknown[] | null => {
    try {
      const v = JSON.parse(s);
      return Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start !== -1 && end > start) {
    return tryParse(cleaned.slice(start, end + 1));
  }
  return null;
}

/**
 * Categorize transactions using the Claude CLI
 * Falls back to null if AI is not available
 */
export async function categorizeTransactionsAI(
  transactions: TransactionInput[]
): Promise<CategoryResult[] | null> {
  const provider = getAiProvider();
  if (!provider) {
    console.log('[AI] claude CLI not available, skipping AI categorization');
    return null;
  }

  if (transactions.length === 0) {
    return [];
  }

  try {
    // Only trust results whose id we actually sent — guards against the model
    // inventing ids or swapping them, which would poison the persisted cache.
    const inputIds = new Set(transactions.map((t) => t.id));

    // Build the transaction list
    const transactionList = transactions
      .map((t, i) => `${i + 1}. [${t.id}] "${t.description}" ${t.amount >= 0 ? '+' : ''}$${t.amount.toFixed(2)}`)
      .join('\n');

    // Load prompt template from file (re-read each time for hot-reload)
    let prompt: string;
    if (existsSync(CATEGORIZE_PROMPT_PATH)) {
      const template = readFileSync(CATEGORIZE_PROMPT_PATH, 'utf-8');
      prompt = template
        .replace('{{CATEGORIES}}', CATEGORIES.join(', '))
        .replace('{{TRANSACTIONS}}', transactionList);
      console.log('[AI] Loaded prompt from:', CATEGORIZE_PROMPT_PATH);
    } else {
      // Fallback to hardcoded prompt if file doesn't exist
      console.log('[AI] Prompt file not found, using default');
      prompt = `You are a financial transaction categorizer. Categorize each transaction into exactly one category.

Categories: ${CATEGORIES.join(', ')}

Rules:
- Income: Positive amounts (payroll, deposits, refunds, interest)
- Transfer: Bank transfers, Zelle, Venmo, wire transfers
- Investment: Brokerage, 401k, stocks, dividends
- Groceries: Supermarkets, grocery stores (Whole Foods, Trader Joe's, Safeway)
- Dining: Restaurants, food delivery (Uber Eats, DoorDash)
- Transportation: Gas, Uber/Lyft rides, parking, public transit
- Utilities: Electric, gas, water, internet, phone bills
- Entertainment: Netflix, Spotify, movies, games, concerts
- Shopping: Amazon, Target, Walmart, clothing, general retail
- Healthcare: Pharmacy, doctor, hospital, insurance
- Travel: Airlines, hotels, Airbnb
- Other: If none of the above fit clearly

Return ONLY a JSON array with objects containing "id", "category", and "confidence" (0.0-1.0).
No explanation, no markdown, just the JSON array.

Transactions:
${transactionList}`;
    }

    const text = await provider.generateText(prompt);

    const parsed = parseJsonArrayResponse(text) as CategoryResult[] | null;
    if (!parsed) {
      console.warn('[AI] Categorization: could not parse a JSON array from response');
      return null;
    }

    // Validate and sanitize results (drop ids we never sent).
    const validResults: CategoryResult[] = parsed
      .filter((r) => r && r.id && r.category && inputIds.has(r.id))
      .map((r) => ({
        id: r.id,
        category: CATEGORIES.includes(r.category as Category) ? (r.category as Category) : 'Other',
        confidence: typeof r.confidence === 'number' ? Math.min(1, Math.max(0, r.confidence)) : 0.8,
      }));

    console.log(`[AI] Categorized ${validResults.length}/${transactions.length} transactions`);
    return validResults;
  } catch (error) {
    console.error('[AI] Categorization error:', error);
    return null;
  }
}

/**
 * Batch categorize transactions (processes in chunks of 20)
 */
export async function batchCategorizeTransactions(
  transactions: TransactionInput[],
  // Larger batches mean fewer `claude -p` spawns per request (each spawn is a
  // full CLI/model call); Claude handles a big transaction list in one prompt.
  batchSize = 50
): Promise<Map<string, { category: Category; confidence: number }>> {
  const results = new Map<string, { category: Category; confidence: number }>();

  if (!getAiProvider() || transactions.length === 0) {
    return results;
  }

  // Process in batches
  for (let i = 0; i < transactions.length; i += batchSize) {
    const batch = transactions.slice(i, i + batchSize);
    const batchResults = await categorizeTransactionsAI(batch);

    if (batchResults) {
      for (const result of batchResults) {
        results.set(result.id, {
          category: result.category,
          confidence: result.confidence,
        });
      }
    }

    // Small delay between batches to respect rate limits
    if (i + batchSize < transactions.length) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  return results;
}

/**
 * Detect recurring transactions using the Claude CLI
 * Falls back to null if AI is not available
 */
export async function detectRecurringAI(
  transactions: TransactionInput[]
): Promise<RecurringResult[] | null> {
  const provider = getAiProvider();
  if (!provider) {
    console.log('[AI] claude CLI not available, skipping AI recurring detection');
    return null;
  }

  if (transactions.length === 0) {
    return [];
  }

  try {
    const inputIds = new Set(transactions.map((t) => t.id));

    // Build the transaction list
    const transactionList = transactions
      .map((t, i) => `${i + 1}. [${t.id}] "${t.description}" ${t.amount >= 0 ? '+' : ''}$${t.amount.toFixed(2)}`)
      .join('\n');

    // Load prompt template from file (re-read each time for hot-reload)
    let prompt: string;
    if (existsSync(RECURRING_PROMPT_PATH)) {
      const template = readFileSync(RECURRING_PROMPT_PATH, 'utf-8');
      prompt = template.replace('{{TRANSACTIONS}}', transactionList);
      console.log('[AI] Loaded recurring prompt from:', RECURRING_PROMPT_PATH);
    } else {
      // Fallback to hardcoded prompt if file doesn't exist
      console.log('[AI] Recurring prompt file not found, using default');
      prompt = `You are a financial analyst specialized in detecting recurring payments and subscriptions.

Analyze these transactions and identify which ones are likely recurring payments (subscriptions, memberships, bills, regular services).

For EACH transaction that appears to be recurring, provide:
- id: The transaction ID
- merchantPattern: Normalized merchant name
- frequency: estimated frequency (weekly, biweekly, monthly, quarterly, yearly)
- confidence: 0.0-1.0 based on how certain you are this is recurring

Even if a transaction appears only ONCE, identify it as recurring if the merchant name suggests it's a subscription or regular bill.

Return ONLY a JSON array with objects containing "id", "merchantPattern", "frequency", and "confidence".
No explanation, no markdown, just the JSON array.
Return an empty array [] if no recurring transactions are detected.

Transactions:
${transactionList}`;
    }

    const text = await provider.generateText(prompt);

    const parsed = parseJsonArrayResponse(text) as RecurringResult[] | null;
    if (!parsed) {
      console.warn('[AI] Recurring detection: could not parse a JSON array from response');
      return null;
    }

    // Validate frequencies
    const validFrequencies: Frequency[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'];

    // Validate and sanitize results (drop ids we never sent).
    const validResults: RecurringResult[] = parsed
      .filter((r) => r && r.id && r.merchantPattern && inputIds.has(r.id))
      .map((r) => ({
        id: r.id,
        merchantPattern: r.merchantPattern,
        frequency: validFrequencies.includes(r.frequency as Frequency) ? (r.frequency as Frequency) : 'monthly',
        confidence: typeof r.confidence === 'number' ? Math.min(1, Math.max(0, r.confidence)) : 0.8,
      }));

    console.log(`[AI] Detected ${validResults.length} recurring transactions from ${transactions.length} total`);
    return validResults;
  } catch (error) {
    console.error('[AI] Recurring detection error:', error);
    return null;
  }
}

/**
 * Batch detect recurring transactions (processes in chunks of 50)
 */
export async function batchDetectRecurring(
  transactions: TransactionInput[],
  batchSize = 50
): Promise<Map<string, { merchantPattern: string; frequency: Frequency; confidence: number }>> {
  const results = new Map<string, { merchantPattern: string; frequency: Frequency; confidence: number }>();

  if (!getAiProvider() || transactions.length === 0) {
    return results;
  }

  // Process in batches
  for (let i = 0; i < transactions.length; i += batchSize) {
    const batch = transactions.slice(i, i + batchSize);
    const batchResults = await detectRecurringAI(batch);

    if (batchResults) {
      for (const result of batchResults) {
        results.set(result.id, {
          merchantPattern: result.merchantPattern,
          frequency: result.frequency,
          confidence: result.confidence,
        });
      }
    }

    // Small delay between batches to respect rate limits
    if (i + batchSize < transactions.length) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  return results;
}

// ============ Property Transaction Analysis ============

interface PropertyTransactionInput {
  date: string;
  type: string;
  party: string;
  property: string;
  description: string;
  amount: number;
}

/**
 * Get the default property analysis prompt template (for UI display)
 */
export function getPropertyAnalyzePromptTemplate(): string {
  if (existsSync(PROPERTY_ANALYZE_PROMPT_PATH)) {
    return readFileSync(PROPERTY_ANALYZE_PROMPT_PATH, 'utf-8');
  }
  return 'Analyze these property transactions for overcharges, duplicate charges, and red flags:\n\n{{TRANSACTIONS}}';
}

/**
 * Analyze property transactions using the Claude CLI
 * Returns free-form markdown analysis
 * Accepts an optional custom prompt to allow user editing
 */
export async function analyzePropertyTransactionsAI(
  transactions: PropertyTransactionInput[],
  customPrompt?: string
): Promise<string | null> {
  const provider = getAiProvider();
  if (!provider) {
    console.log('[AI] claude CLI not available, skipping property analysis');
    return null;
  }

  if (transactions.length === 0) {
    return null;
  }

  try {
    // Build the transaction list
    const transactionList = transactions
      .map(
        (t, i) =>
          `${i + 1}. [${t.date}] Type: ${t.type} | Party: ${t.party} | Property: ${t.property} | "${t.description}" | ${t.amount >= 0 ? '+' : ''}$${t.amount.toFixed(2)}`
      )
      .join('\n');

    let prompt: string;

    if (customPrompt) {
      // User provided an edited prompt
      prompt = customPrompt.includes('{{TRANSACTIONS}}')
        ? customPrompt.replace('{{TRANSACTIONS}}', transactionList)
        : customPrompt + '\n\nTransactions:\n' + transactionList;
    } else if (existsSync(PROPERTY_ANALYZE_PROMPT_PATH)) {
      const template = readFileSync(PROPERTY_ANALYZE_PROMPT_PATH, 'utf-8');
      prompt = template.replace('{{TRANSACTIONS}}', transactionList);
      console.log('[AI] Loaded property analysis prompt from:', PROPERTY_ANALYZE_PROMPT_PATH);
    } else {
      console.log('[AI] Property analysis prompt file not found, using default');
      prompt = `Analyze these property transactions for overcharges, duplicate charges, and red flags:\n\n${transactionList}`;
    }

    const text = await provider.generateText(prompt);

    console.log(`[AI] Property analysis complete for ${transactions.length} transactions`);
    return text;
  } catch (error) {
    console.error('[AI] Property analysis error:', error);
    return null;
  }
}
