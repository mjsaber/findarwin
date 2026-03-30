# Transaction Search Feature

## Overview

Add client-side search to the Transactions page, allowing users to filter the displayed transaction list by description, account name, or amount.

## Motivation

The Transactions page currently supports filtering by account, date range, income/spend type, and chart period drill-down. However, there is no way to search for a specific transaction by text (e.g., "Costco", "Payroll", or a specific dollar amount). This feature fills that gap.

## Design

### Scope

- **Client-side only**: Filters the already-loaded/paginated transactions in the browser. No backend changes needed.
- **Search fields**: description, account name, formatted amount (e.g., "$500.00")
- **Matching**: Case-insensitive substring match

### UI Layout

The search input is placed in the transaction table header bar (`px-6 py-4 border-b`), positioned between the "Transactions (count)" title on the left and the All/Income/Spend tabs on the right.

- **Input**: Standard text input with `border rounded px-3 py-1.5 text-sm` styling, consistent with the existing Date Range dropdown
- **Placeholder**: `"Search description, account, amount..."`
- **Clear button**: An "X" button inside the input, visible only when the query is non-empty
- **Width**: Fixed reasonable width (~250px) so it doesn't push the tabs off-screen

### State

One new piece of state in the `Transactions` component:

- `searchQuery: string` — default `""`

### Filtering Logic

The existing `filteredTransactions` useMemo is extended with an additional step:

1. Start with `baseTransactions` (period-selected or paginated)
2. Apply income/spend filter (existing)
3. Apply sort by amount when type filter is active (existing)
4. **New**: If `searchQuery` is non-empty, filter to transactions where any of these contain the query (case-insensitive):
   - `txn.description`
   - `txn.accountName`
   - `formatCurrency(txn.amount)` — allows searching "$500" or "500.00"

### Count Display

The transaction count in the header updates to show filtered vs. total when a search is active:
- No search: `"Transactions (156)"`
- With search: `"Transactions (12 of 156)"`

### Interaction with Existing Filters

- Search applies **on top of** all other filters (accounts, dates, income/spend tabs, chart period)
- Changing accounts, date preset, or chart period selection **resets** `searchQuery` to `""` to avoid confusion with stale search terms
- The empty state message when no results match includes mention of the search query

### Files Modified

- `client/src/pages/Transactions.tsx` — all changes are in this single file

### No Backend Changes

Search is purely client-side. The existing `GET /transactions` endpoint is unchanged.

## Testing

- Manual testing: verify search filters by description, account name, and amount
- Verify search combines correctly with account filter, date preset, income/spend tabs, and chart period drill-down
- Verify search resets when changing accounts, dates, or period
- Verify clear button resets search and shows all transactions
- Verify count display shows "X of Y" format during active search
- Verify empty state message mentions search when query is active
