# PRD: Earnings Tab - Daily Earned Balance

## Overview

A new "Earnings" tab that shows users their expected total balance including prorated salary earnings, even before payday arrives. The balance ticks up every second, creating a "feel good" experience of watching money grow daily.

## Problem Statement

Users only see their actual bank balance, which jumps on paydays. They don't get a sense of "earning" money daily between paychecks. This feature provides psychological benefit by showing earned-but-not-yet-paid income.

## User Stories

1. As a user, I want to see my balance grow daily so I feel good about my earnings
2. As a user, I want to select which account labels contribute to my balance
3. As a user, I want the system to detect my recurring income automatically
4. As a user, I want to confirm/edit detected recurring income before it's used
5. As a user, I want accurate tracking that resets when actual salary arrives

## Feature Specification

### 1. Label Selection

- User can select which labels to include in balance calculation
- **Default labels:** Banking, Investment, Credit
- Credit accounts contribute as negative (spending reduces balance)
- Selection persists across sessions

### 2. Recurring Income Detection

- AI analyzes transactions from **Banking label accounts only**
- Detects patterns matching recurring income
- Presents candidates for user confirmation
- User can add, edit, or remove detected income sources

### 3. Recurring Income Data Model

```
RecurringIncome {
  id: string (cuid)
  name: string (e.g., "Main Job", "Side Gig")
  expectedAmount: number
  scheduleType: "monthly" | "semi-monthly" | "bi-weekly" | "weekly"
  payDay1: number (1-31, day of month for monthly/semi-monthly)
  payDay2: number | null (for semi-monthly only)
  referenceDate: Date | null (for bi-weekly/weekly, anchor date)
  sourceAccountId: string
  lastPaidDate: Date | null
  lastPaidAmount: number | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}
```

### 4. Proration Logic

Daily rate calculation by schedule type:

| Schedule | Days Between | Daily Rate |
|----------|-------------|------------|
| Monthly | ~30 | amount / 30 |
| Semi-monthly | ~15 | amount / 15 |
| Bi-weekly | 14 | amount / 14 |
| Weekly | 7 | amount / 7 |

**Accrual formula:**
```
accruedEarnings = dailyRate × daysSinceLastPay
displayBalance = realBalance + Σ(accruedEarnings for all active incomes)
```

**Cap:** Never accrue more than `expectedAmount` per pay period.

### 5. Reset Logic

**Trigger:** On API call (daily cronjob calls this endpoint)

**Matching criteria:**
- Transaction from correct `sourceAccountId`
- Amount within **30% tolerance** of `expectedAmount`
- Date within **±3 days** of expected pay date
- Transaction type: income/deposit (positive amount)

**Expected pay date calculation:**
- Monthly: `payDay1` of current/previous month
- Semi-monthly: `payDay1` or `payDay2` of current/previous month
- Bi-weekly: Every 14 days from `referenceDate`
- Weekly: Every 7 days from `referenceDate`

**On match:**
- Set `lastPaidDate` to transaction date
- Set `lastPaidAmount` to actual amount
- Reset accrual for that income source (start from 0)

**Edge cases:**

| Scenario | Behavior |
|----------|----------|
| Salary early (within ±3 days) | Reset on detection |
| Salary late (within ±3 days) | Keep accruing until detected |
| Salary very late (outside window) | Cap at expectedAmount, flag for review |
| Amount outside 30% tolerance | Don't auto-reset, flag for review |

### 6. UI Design

**New tab:** "Earnings" in main navigation

**Main display:**
- Large animated balance counter (ticks up every second)
- Breakdown showing:
  - Real balance (sum of selected labels)
  - Accrued earnings (sum of all prorated income)
  - Total (real + accrued)

**Secondary elements:**
- Progress indicator toward next payday
- List of active recurring income sources
- Settings to manage label selection and income sources

### 7. API Endpoints

```
GET /earnings/balance
  - Query: labelIds (optional, uses default if not provided)
  - Returns: { realBalance, accruedEarnings, totalBalance, incomeBreakdown[] }

GET /earnings/recurring-income
  - Returns: all RecurringIncome records

POST /earnings/recurring-income
  - Body: { name, expectedAmount, scheduleType, payDay1, payDay2?, referenceDate?, sourceAccountId }
  - Creates confirmed recurring income

PATCH /earnings/recurring-income/:id
  - Update recurring income

DELETE /earnings/recurring-income/:id
  - Delete recurring income

POST /earnings/detect-income
  - AI analyzes Banking transactions
  - Returns: candidate recurring income patterns

POST /earnings/check-resets
  - Called by daily cronjob
  - Scans for matching salary transactions
  - Updates lastPaidDate for matched income sources
  - Returns: { resetCount, flaggedForReview[] }

GET /earnings/settings
  - Returns: { selectedLabelIds }

PUT /earnings/settings
  - Body: { selectedLabelIds }
  - Persists label selection
```

## Technical Considerations

- Ticking animation: Client-side calculation based on dailyRate, updates every second
- Cronjob: External scheduler calls `/earnings/check-resets` daily
- AI detection: Use existing Gemini integration for pattern recognition

## Success Metrics

- User engagement: Time spent on Earnings tab
- Accuracy: Reset detection rate (matched vs missed)
- User satisfaction: Confirmed income sources vs removed suggestions

## Out of Scope (v1)

- Push notifications on payday
- Historical earnings graph
- Multiple currency support
