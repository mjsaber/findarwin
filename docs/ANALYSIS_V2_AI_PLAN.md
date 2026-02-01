# Analysis V2: AI Integration Plan

## Overview

Enhance the existing heuristic-based analysis with **Gemini 2.0 Flash API** for smarter categorization and pattern detection. Using Gemini's free tier to keep costs at zero while improving accuracy.

## Architecture Decision

### Option A: Direct Claude API calls from endpoints
```
Client → Server → Claude API → Response
```
- Pros: Simple, no new infrastructure
- Cons: Latency on each request, higher API costs

### Option B: Background processing with caching
```
Client → Server → Cache (if available)
                ↓
         Background job → Claude API → Save to DB
```
- Pros: Fast responses, lower costs (batch processing)
- Cons: More complex, results may be stale

### **Recommended: Hybrid Approach**

1. **Categories**: Process in background, cache results
   - Run categorization when new transactions sync
   - Store category in Transaction table
   - UI reads from cache, shows "analyzing..." for new ones

2. **Recurring**: Keep heuristics (works well)
   - Pattern detection is deterministic
   - AI not needed for frequency analysis

3. **Suspicious**: Real-time + heuristics
   - Use heuristics for statistical outliers (fast)
   - Optionally use AI for complex pattern analysis (on-demand)

---

## Implementation Plan

### Phase 1: Infrastructure Setup

#### 1.1 Install Google Generative AI SDK
```bash
cd server && npm install @google/generative-ai
```

#### 1.2 Add environment variable
```env
GEMINI_API_KEY=your-api-key-here
```

Get API key from: https://aistudio.google.com/apikey

#### 1.3 Create AI service module
```
server/src/services/ai.service.ts
```

### Model Selection: Gemini 2.0 Flash

**Why Gemini 2.0 Flash:**
- Free tier with generous rate limits
- $0.10/$0.40 per million tokens if exceeding free tier
- Fast responses (~1-2 seconds)
- Good JSON output reliability
- 1M token context window

### Phase 2: Category Enhancement

#### 2.1 Schema Changes
```prisma
model Transaction {
  // ... existing fields
  category      String?        // AI-assigned category
  categoryConf  Float?         // Confidence score (0-1)
  categorizedAt DateTime?      // When AI categorized
}
```

#### 2.2 Batch Categorization Job
- Triggered after transaction sync
- Process uncategorized transactions in batches of 20
- Store results in DB

#### 2.3 Prompt Design
```
System: You are a financial transaction categorizer. Categorize each transaction into exactly one category.

Categories: Groceries, Dining, Transportation, Utilities, Entertainment, Shopping, Healthcare, Travel, Income, Transfer, Investment, Other

For each transaction, return JSON:
{"id": "...", "category": "...", "confidence": 0.95}

Rules:
- Income: Positive amounts (payroll, deposits, refunds)
- Transfer: Bank transfers, Zelle, Venmo
- Use context clues in merchant names
- If uncertain, use "Other" with lower confidence

Transactions:
1. [id1] "WHOLE FOODS MARKET #123" -$87.32
2. [id2] "UBER TRIP HELP.UBER.COM" -$23.50
...
```

#### 2.4 Update Categorize Endpoint
- Return cached categories from DB
- Fall back to heuristics for uncategorized
- Include `source: "ai" | "heuristic"` in response

### Phase 3: Suspicious Enhancement (Optional)

#### 3.1 AI-Assisted Pattern Analysis
- Only for high-value flagged transactions
- Ask AI to explain why transaction might be suspicious
- Add "AI insight" field to suspicious results

#### 3.2 Prompt Design
```
Analyze this transaction for potential fraud or unusual activity:
- Description: "AMAZON MARKETPLACE"
- Amount: -$1,299.99
- User's typical Amazon spend: $50-150
- Historical data: [recent transactions]

Is this suspicious? Why or why not?
```

---

## Cost Analysis

### Gemini Free Tier Limits
- 15 requests per minute (RPM)
- 1,500 requests per day (RPD)
- 1 million tokens per minute (TPM)

### Estimated Usage
- ~500 transactions/month
- Batch size: 20 transactions
- ~25 API calls/month for categorization
- Well within free tier limits

### Estimated Monthly Cost
**$0.00** - Free tier covers our usage

If exceeding free tier:
- Input: 500 × 50 tokens = 25,000 tokens × $0.10/1M = $0.0025
- Output: 500 × 30 tokens = 15,000 tokens × $0.40/1M = $0.006
- **Total: ~$0.01/month** (negligible)

---

## Error Handling

### API Failures
1. Retry with exponential backoff (3 attempts)
2. Fall back to heuristic categorization
3. Log error, don't block user

### Rate Limits
1. Queue requests, process in batches
2. Respect Anthropic rate limits
3. Add delay between batch calls

### Invalid Responses
1. Validate JSON structure
2. Check category is in allowed list
3. Default to "Other" if parsing fails

---

## Migration Strategy

1. **Add nullable fields** to Transaction table
2. **Deploy new code** with AI service disabled
3. **Enable AI service** via feature flag
4. **Backfill** existing transactions (optional, low priority)

---

## Files to Create/Modify

### New Files
- `server/src/services/ai.service.ts` - Claude API wrapper
- `server/src/services/categorization.service.ts` - Batch categorization logic
- `server/src/jobs/categorize.job.ts` - Background job runner

### Modified Files
- `server/package.json` - Add @anthropic-ai/sdk
- `server/prisma/schema.prisma` - Add category fields
- `server/src/routes/analysis.route.ts` - Use cached categories
- `server/src/routes/sync.route.ts` - Trigger categorization after sync

---

## Questions to Resolve

1. **Feature flag**: How to enable/disable AI? Environment variable?
2. **Backfill**: Should we categorize historical transactions?
3. **Override**: Should users be able to correct AI categories?
4. **Cost tracking**: Do we need to track API usage/costs?

---

## Timeline

| Phase | Task | Estimate |
|-------|------|----------|
| 1.1 | Install SDK, add env var | Quick |
| 1.2 | Create AI service module | Quick |
| 2.1 | Schema migration | Quick |
| 2.2 | Batch categorization job | Medium |
| 2.3 | Prompt testing/refinement | Medium |
| 2.4 | Update endpoints | Quick |
| 3.x | Suspicious enhancement | Deferred |

