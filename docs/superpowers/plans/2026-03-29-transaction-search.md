# Transaction Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a client-side search input to the Transactions page that filters displayed transactions by description, account name, or formatted amount.

**Architecture:** Single-file change to `Transactions.tsx`. A new `searchQuery` state drives an additional filter step in the existing `filteredTransactions` useMemo. The search input sits in the transaction table header bar between the title and the type-filter tabs.

**Tech Stack:** React 18, Tailwind CSS (existing)

**Spec:** `docs/superpowers/specs/2026-03-29-transaction-search-design.md`

---

### File Map

- Modify: `client/src/pages/Transactions.tsx`

No new files. No backend changes. No new dependencies.

---

### Task 1: Add search state and reset behavior

**Files:**
- Modify: `client/src/pages/Transactions.tsx:63-75` (state declarations area)
- Modify: `client/src/pages/Transactions.tsx:216-233` (account toggle/select handlers)

- [ ] **Step 1: Add `searchQuery` state**

In `Transactions.tsx`, after line 75 (`const limit = 50;`), add:

```tsx
const [searchQuery, setSearchQuery] = useState('');
```

- [ ] **Step 2: Reset search when account filter changes**

In `handleAccountToggle` (line 216), add `setSearchQuery('');` before `setOffset(0);`:

```tsx
const handleAccountToggle = (accountId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
    setSearchQuery('');
    setOffset(0);
  };
```

In `handleSelectAll` (line 225), add `setSearchQuery('');` before `setOffset(0);`:

```tsx
const handleSelectAll = () => {
    if (selectedAccountIds.length === accounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(accounts.map((a) => a.id));
    }
    setSearchQuery('');
    setOffset(0);
  };
```

- [ ] **Step 3: Reset search when date preset changes**

In the date preset `<select>` onChange handler (line 422), add `setSearchQuery('')`:

```tsx
onChange={(e) => {
  setDatePreset(e.target.value as DatePreset);
  setSearchQuery('');
  setOffset(0);
}}
```

- [ ] **Step 4: Reset search when chart period changes**

In `handleChartClick` (line 290), add `setSearchQuery('');` at the start of each branch:

```tsx
const handleChartClick = useCallback(
    (_event: any, elements: any[]) => {
      if (elements.length === 0) return;
      const index = elements[0].index;
      const datasetIndex = elements[0].datasetIndex;
      const period = trends[index]?.period;
      if (!period) return;

      setSearchQuery('');
      if (selectedPeriod === period) {
        setSelectedPeriod(null);
        setTxTypeFilter('all');
      } else {
        setSelectedPeriod(period);
        setTxTypeFilter(datasetIndex === 0 ? 'income' : 'spend');
        setTimeout(() => {
          tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
      }
    },
    [trends, selectedPeriod]
  );
```

- [ ] **Step 5: Verify the app compiles**

Run:
```bash
cd client && npx tsc --noEmit
```
Expected: No errors (the state is added but not yet used in JSX — that's fine, unused vars may warn but won't error).

- [ ] **Step 6: Commit**

```bash
git add client/src/pages/Transactions.tsx
git commit -m "feat(transactions): add searchQuery state with reset on filter changes"
```

---

### Task 2: Wire search into filtering logic

**Files:**
- Modify: `client/src/pages/Transactions.tsx:349-364` (filteredTransactions useMemo)

- [ ] **Step 1: Extend the `filteredTransactions` useMemo to include search filtering**

Replace the existing `filteredTransactions` useMemo (lines 349-364) with:

```tsx
const filteredTransactions = useMemo(() => {
    let filtered = selectedPeriod && periodTransactions ? periodTransactions : transactions;

    if (txTypeFilter === 'income') {
      filtered = filtered.filter((txn) => txn.amount >= 0);
    } else if (txTypeFilter === 'spend') {
      filtered = filtered.filter((txn) => txn.amount < 0);
    }

    if (txTypeFilter !== 'all') {
      filtered = [...filtered].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    }

    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      filtered = filtered.filter((txn) =>
        txn.description.toLowerCase().includes(query) ||
        txn.accountName.toLowerCase().includes(query) ||
        formatCurrency(txn.amount).toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [transactions, periodTransactions, selectedPeriod, txTypeFilter, searchQuery]);
```

- [ ] **Step 2: Verify the app compiles**

Run:
```bash
cd client && npx tsc --noEmit
```
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add client/src/pages/Transactions.tsx
git commit -m "feat(transactions): wire searchQuery into filteredTransactions useMemo"
```

---

### Task 3: Add search input UI to the table header

**Files:**
- Modify: `client/src/pages/Transactions.tsx:496-522` (transaction list header area)

- [ ] **Step 1: Add the search input between the title and the type-filter tabs**

Replace the transaction list header `<div>` (lines 497-521) with:

```tsx
<div className="px-6 py-4 border-b border-gray-200">
  <div className="flex justify-between items-center gap-4">
    <h3 className="text-lg font-medium whitespace-nowrap">
      Transactions{' '}
      ({searchQuery.trim()
        ? `${filteredTransactions.length} of ${summary?.transactionCount || 0}`
        : summary?.transactionCount || 0})
    </h3>
    <div className="relative w-64">
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search description, account, amount..."
        className="w-full border rounded px-3 py-1.5 text-sm pr-8"
      />
      {searchQuery && (
        <button
          onClick={() => setSearchQuery('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-sm"
          aria-label="Clear search"
        >
          &times;
        </button>
      )}
    </div>
    <div className="flex gap-1">
      {([
        { key: 'all' as const, label: 'All', count: baseTransactions.length },
        { key: 'income' as const, label: 'Income', count: incomeCount },
        { key: 'spend' as const, label: 'Spend', count: spendCount },
      ]).map((tab) => (
        <button
          key={tab.key}
          onClick={() => setTxTypeFilter(tab.key)}
          className={`px-3 py-1 rounded text-sm ${
            txTypeFilter === tab.key
              ? 'bg-indigo-600 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
          }`}
        >
          {tab.label} ({tab.count})
        </button>
      ))}
    </div>
  </div>
</div>
```

- [ ] **Step 2: Verify the app compiles**

Run:
```bash
cd client && npx tsc --noEmit
```
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add client/src/pages/Transactions.tsx
git commit -m "feat(transactions): add search input UI to table header"
```

---

### Task 4: Update empty state message for search

**Files:**
- Modify: `client/src/pages/Transactions.tsx:602-609` (empty state section)

- [ ] **Step 1: Update the empty state to mention search**

Replace the empty state `<div>` (lines 602-609) with:

```tsx
{!loading && filteredTransactions.length === 0 && (
  <div className="px-6 py-12 text-center text-gray-500">
    {searchQuery.trim()
      ? `No transactions matching "${searchQuery.trim()}".`
      : selectedPeriod || txTypeFilter !== 'all'
      ? 'No transactions match the current filters.'
      : 'No transactions found. Try adjusting your filters or sync your accounts.'}
  </div>
)}
```

- [ ] **Step 2: Verify the app compiles**

Run:
```bash
cd client && npx tsc --noEmit
```
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add client/src/pages/Transactions.tsx
git commit -m "feat(transactions): update empty state message for search"
```

---

### Task 5: Build and manual verification

- [ ] **Step 1: Build the frontend**

Run:
```bash
cd client && npm run build
```
Expected: Build succeeds with no errors.

- [ ] **Step 2: Start dev server and manually verify**

Run:
```bash
cd server && npm run dev &
cd client && npm run dev &
```

Open `http://localhost:5173` and navigate to Transactions. Verify:

1. Search input appears between "Transactions (count)" and the All/Income/Spend tabs
2. Typing "costco" (or any known description) filters the list instantly
3. Typing a bank account name filters to that account's transactions
4. Typing "$" or a dollar amount like "500" matches formatted amounts
5. The count shows "X of Y" format while searching
6. The X (clear) button appears when text is entered and clears the search
7. Changing account filter resets the search input
8. Changing date preset resets the search input
9. Clicking a chart period resets the search input
10. Empty state shows "No transactions matching 'query'" when search has no results
11. Search works correctly combined with Income/Spend tab filters

- [ ] **Step 3: Final commit (if any tweaks needed)**

```bash
git add client/src/pages/Transactions.tsx
git commit -m "feat(transactions): finalize transaction search feature"
```
