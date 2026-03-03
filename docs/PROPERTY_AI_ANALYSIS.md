# AI Property Transaction Analysis

## Overview
AI-powered analysis for AppFolio property transactions. Users select transactions via checkboxes, view/edit the AI prompt, and get a markdown report covering overcharges, tenant responsibility, cost savings, vendor comparison, duplicates, and red flags.

## Architecture

### Data Flow
1. User selects transactions via checkboxes in Property page
2. Clicks "Analyze" in floating action bar → opens modal
3. Modal fetches default prompt template from `GET /property-transactions/analyze/prompt`
4. User can edit the prompt (supports `{{TRANSACTIONS}}` placeholder)
5. Clicks "Run Analysis" → `POST /property-transactions/analyze` with transactions + prompt
6. Backend calls Gemini AI (`gemini-2.0-flash`) with the prompt
7. Returns free-form markdown → rendered in modal via `react-markdown`

### Key Decisions
- **AI Provider**: Existing Gemini setup (no new dependencies on backend)
- **No caching**: Results live only in React component state, not persisted to DB
- **Editable prompt**: Template loaded from `server/prompts/property-analyze.txt`, hot-reloadable
- **Markdown output**: Unlike categorize/recurring which return structured JSON, this returns free-form markdown for richer analysis

## API Endpoints

### GET /property-transactions/analyze/prompt
Returns the default prompt template and AI availability status.

**Response:**
```json
{
  "prompt": "You are a property management financial analyst...\n\n{{TRANSACTIONS}}",
  "aiEnabled": true
}
```

### POST /property-transactions/analyze
Analyze selected property transactions using AI.

**Request:**
```json
{
  "transactions": [
    {
      "date": "2026-02-10T00:00:00.000Z",
      "type": "Cash Out",
      "party": "Top 1 Home Plumbing",
      "property": "1901 - 04",
      "description": "Plumbing repair",
      "amount": -345
    }
  ],
  "prompt": "optional custom prompt with {{TRANSACTIONS}} placeholder"
}
```

**Response:**
```json
{
  "analysis": "## Overcharge Detection\n\n- The plumbing charge of $345..."
}
```

**Errors:**
- `400` — Empty or invalid transactions array
- `503` — AI not available (no GEMINI_API_KEY)
- `500` — AI call failed

## Analysis Areas
The default prompt instructs the AI to evaluate:

1. **Overcharge Detection** — Flags unusually high charges compared to typical rates
2. **Tenant vs Landlord Responsibility** — Identifies who should pay for each repair/maintenance
3. **Cost-Saving Suggestions** — Bundling, volume discounts, cheaper vendors
4. **Vendor Comparison** — Compares charges across vendors for similar services
5. **Duplicate Charge Detection** — Similar dates, amounts, descriptions
6. **Red Flags** — Unusual or suspicious transactions

## Frontend UX

### Selection System
- Checkbox column (first column) in transaction table
- "Select All" toggle in header
- Selected rows highlighted with `bg-indigo-50`
- Selection clears when filters change

### Floating Action Bar
- Fixed bottom-center, appears when items selected
- Shows count + "Analyze" button + clear button
- Dark background (`bg-gray-900`) with rounded pill shape

### Analysis Modal
- Full overlay with max-width 4xl
- Editable textarea showing prompt template
- Hint about `{{TRANSACTIONS}}` placeholder usage
- "Run Analysis" button with loading spinner
- Results rendered as styled markdown (`prose` class via @tailwindcss/typography)

## Files Changed
- `server/prompts/property-analyze.txt` — New prompt template
- `server/src/services/ai.service.ts` — `analyzePropertyTransactionsAI()` + `getPropertyAnalyzePromptTemplate()`
- `server/src/routes/property-transaction.route.ts` — `GET /analyze/prompt` + `POST /analyze`
- `client/src/pages/Property.tsx` — Selection, floating bar, modal
- `client/tailwind.config.js` — Added `@tailwindcss/typography` plugin
- `server/src/routes/property-transaction.route.test.ts` — Analyze endpoint tests
