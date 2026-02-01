import { GoogleGenerativeAI } from '@google/generative-ai';

// Initialize Gemini client
const apiKey = process.env.GEMINI_API_KEY;
let genAI: GoogleGenerativeAI | null = null;

if (apiKey) {
  genAI = new GoogleGenerativeAI(apiKey);
}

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

/**
 * Check if AI service is available
 */
export function isAIEnabled(): boolean {
  return genAI !== null;
}

/**
 * Categorize transactions using Gemini AI
 * Falls back to null if AI is not available
 */
export async function categorizeTransactionsAI(
  transactions: TransactionInput[]
): Promise<CategoryResult[] | null> {
  if (!genAI) {
    console.log('[AI] Gemini API key not configured, skipping AI categorization');
    return null;
  }

  if (transactions.length === 0) {
    return [];
  }

  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    // Build the prompt
    const transactionList = transactions
      .map((t, i) => `${i + 1}. [${t.id}] "${t.description}" ${t.amount >= 0 ? '+' : ''}$${t.amount.toFixed(2)}`)
      .join('\n');

    const prompt = `You are a financial transaction categorizer. Categorize each transaction into exactly one category.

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

    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();

    // Parse JSON response
    // Remove any markdown code blocks if present
    const cleanedText = text
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();

    const parsed = JSON.parse(cleanedText) as CategoryResult[];

    // Validate and sanitize results
    const validResults: CategoryResult[] = parsed
      .filter((r) => r.id && r.category)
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
  batchSize = 20
): Promise<Map<string, { category: Category; confidence: number }>> {
  const results = new Map<string, { category: Category; confidence: number }>();

  if (!genAI || transactions.length === 0) {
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
