# Feature: Account Labels

## Overview

Add a labeling system to organize accounts into custom categories (e.g., "Retirement", "Emergency Fund", "Real Estate"). Labels aggregate account balances for a simplified dashboard view.

## User Stories

1. **As a user**, I want to create custom labels so I can categorize my accounts meaningfully
2. **As a user**, I want to assign labels to accounts so related accounts are grouped together
3. **As a user**, I want to see my dashboard summarized by label so I get a high-level financial overview
4. **As a user**, I want to manage (edit/delete) labels as my financial organization evolves

## Requirements

### New Page: Labels Management (`/labels`)

**Label CRUD:**
- [ ] Create new label with a name
- [ ] View all existing labels
- [ ] Edit label name
- [ ] Delete label (with confirmation)

**Account Assignment:**
- [ ] View all accounts (grouped by user/family)
- [ ] Assign/unassign label to each account via dropdown or checkbox
- [ ] An account can have exactly one label (or none)
- [ ] Show which accounts are currently attached to each label

### Dashboard Changes (`/`)

**New Aggregated View:**
- [ ] Group accounts by label
- [ ] Show label-level totals (sum of all accounts with that label)
- [ ] Show individual account balances within each label group
- [ ] Handle unlabeled accounts (show in "Unlabeled" section or hide)

**Removed Features:**
- [ ] Remove "Hidden/Visible" toggle button
- [ ] Remove "Asset/Liability" toggle button
- [ ] Remove `includeInCharts` and `isLiability` logic from balance calculations

### Database Schema

**New Label Model (Global):**
```prisma
model Label {
  id        String    @id @default(uuid())
  name      String    @unique
  accounts  Account[]
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
}
```

**Account Model Changes:**
```prisma
model Account {
  // ... existing fields ...

  // Add:
  labelId   String?
  label     Label?    @relation(fields: [labelId], references: [id])

  // Remove:
  // includeInCharts  Boolean  @default(true)   -- REMOVE
  // isLiability      Boolean  @default(false)  -- REMOVE
}
```

### API Endpoints

**Labels:**
- `GET /labels` - List all labels with attached accounts
- `POST /labels` - Create label `{ name }`
- `PATCH /labels/:id` - Update label `{ name }`
- `DELETE /labels/:id` - Delete label (unassigns accounts, does not delete them)

**Account Assignment:**
- `PATCH /accounts/:id` - Update account `{ labelId }` (existing endpoint, add field)

## UI Mockup (Text)

### Labels Page (`/labels`)

```
┌─────────────────────────────────────────────────────┐
│  Labels                          [+ New Label]      │
├─────────────────────────────────────────────────────┤
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │ Retirement                    [Edit] [Delete]│   │
│  │   • 401k - Fidelity           $125,000      │   │
│  │   • IRA - Vanguard            $45,000       │   │
│  │   Total: $170,000                           │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │ Emergency Fund                [Edit] [Delete]│   │
│  │   • Savings - Chase           $15,000       │   │
│  │   Total: $15,000                            │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  ── Unlabeled Accounts ──                          │
│  │   • Checking - Chase          $5,000        │   │
│  │   • Credit Card - Amex        -$2,000       │   │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### Dashboard Page (`/`)

```
┌─────────────────────────────────────────────────────┐
│  Dashboard                                          │
│  Total Net Worth: $188,000                         │
├─────────────────────────────────────────────────────┤
│                                                     │
│  Retirement                              $170,000   │
│    └ 401k - Fidelity         $125,000              │
│    └ IRA - Vanguard          $45,000               │
│                                                     │
│  Emergency Fund                          $15,000    │
│    └ Savings - Chase         $15,000               │
│                                                     │
│  Unlabeled                               $3,000     │
│    └ Checking - Chase        $5,000                │
│    └ Credit Card - Amex      -$2,000               │
│                                                     │
└─────────────────────────────────────────────────────┘
```

## Design Decisions

1. **Label Scope**: Global - all families share the same label pool
2. **Account-Label Relationship**: One label per account (or none)
3. **Unlabeled Accounts**: Show in "Unlabeled" section on dashboard
4. **Liability Handling**: Use negative balances from SimpleFIN (no manual override needed)

## Implementation Phases

### Phase 1: Database & API
- Add Label model to Prisma schema
- Create migration
- Implement label CRUD endpoints
- Add labelId to account update endpoint

### Phase 2: Labels Page
- Create `/labels` route
- Build label management UI
- Build account assignment UI

### Phase 3: Dashboard Update
- Refactor to group by labels
- Remove Hidden/Asset buttons
- Update balance calculations

### Phase 4: Cleanup
- Remove `includeInCharts` and `isLiability` from schema
- Create migration to drop columns
- Update SimpleFIN sync to not set these fields
