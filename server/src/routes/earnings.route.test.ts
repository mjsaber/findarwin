import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

describe('Earnings Endpoints', () => {
  let bankingLabelId: string;
  let investmentLabelId: string;
  let creditLabelId: string;
  let bankAccountId: string;
  let investmentAccountId: string;
  let creditAccountId: string;

  beforeAll(async () => {
    // Clean up test data
    await prisma.recurringIncome.deleteMany();
    await prisma.earningsSettings.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();

    // Create test labels
    const bankingLabel = await prisma.label.create({
      data: { name: 'Banking' },
    });
    bankingLabelId = bankingLabel.id;

    const investmentLabel = await prisma.label.create({
      data: { name: 'Investment' },
    });
    investmentLabelId = investmentLabel.id;

    const creditLabel = await prisma.label.create({
      data: { name: 'Credit' },
    });
    creditLabelId = creditLabel.id;

    // Create test accounts
    const bankAccount = await prisma.account.create({
      data: {
        accountName: 'Checking Account',
        institutionName: 'Bank of Test',
        balance: 10000,
        labelId: bankingLabelId,
      },
    });
    bankAccountId = bankAccount.id;

    const investmentAccount = await prisma.account.create({
      data: {
        accountName: 'Brokerage',
        institutionName: 'Investment Co',
        balance: 50000,
        labelId: investmentLabelId,
      },
    });
    investmentAccountId = investmentAccount.id;

    const creditAccount = await prisma.account.create({
      data: {
        accountName: 'Credit Card',
        institutionName: 'Card Co',
        balance: -2000,
        labelId: creditLabelId,
      },
    });
    creditAccountId = creditAccount.id;
  });

  afterAll(async () => {
    await prisma.recurringIncome.deleteMany();
    await prisma.earningsSettings.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();
  });

  describe('Recurring Income CRUD', () => {
    beforeEach(async () => {
      await prisma.recurringIncome.deleteMany();
    });

    describe('POST /earnings/recurring-income', () => {
      it('should create a monthly recurring income', async () => {
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Main Salary',
            expectedAmount: 5000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          });

        expect(res.status).toBe(201);
        expect(res.body.name).toBe('Main Salary');
        expect(res.body.expectedAmount).toBe(5000);
        expect(res.body.scheduleType).toBe('monthly');
        expect(res.body.payDay1).toBe(1);
        expect(res.body.isActive).toBe(true);
      });

      it('should create a semi-monthly recurring income', async () => {
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Bi-Monthly Pay',
            expectedAmount: 2500,
            scheduleType: 'semi-monthly',
            payDay1: 1,
            payDay2: 15,
            sourceAccountId: bankAccountId,
          });

        expect(res.status).toBe(201);
        expect(res.body.payDay1).toBe(1);
        expect(res.body.payDay2).toBe(15);
      });

      it('should create a bi-weekly recurring income with reference date', async () => {
        const refDate = new Date('2026-01-10');
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Bi-Weekly Pay',
            expectedAmount: 2000,
            scheduleType: 'bi-weekly',
            payDay1: 5, // Friday
            referenceDate: refDate.toISOString(),
            sourceAccountId: bankAccountId,
          });

        expect(res.status).toBe(201);
        expect(res.body.scheduleType).toBe('bi-weekly');
        expect(res.body.referenceDate).toBeDefined();
      });

      it('should reject invalid schedule type', async () => {
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Invalid',
            expectedAmount: 1000,
            scheduleType: 'invalid',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          });

        expect(res.status).toBe(400);
      });

      it('should reject missing required fields', async () => {
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Missing Fields',
          });

        expect(res.status).toBe(400);
      });

      it('should reject invalid payDay (out of range)', async () => {
        const res = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: 'Invalid Day',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 32,
            sourceAccountId: bankAccountId,
          });

        expect(res.status).toBe(400);
      });
    });

    describe('GET /earnings/recurring-income', () => {
      it('should return all recurring income records', async () => {
        // Create test data
        await prisma.recurringIncome.create({
          data: {
            name: 'Test Income 1',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          },
        });
        await prisma.recurringIncome.create({
          data: {
            name: 'Test Income 2',
            expectedAmount: 2000,
            scheduleType: 'monthly',
            payDay1: 15,
            sourceAccountId: bankAccountId,
          },
        });

        const res = await request(app).get('/earnings/recurring-income');

        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(2);
      });

      it('should include source account info', async () => {
        await prisma.recurringIncome.create({
          data: {
            name: 'Test Income',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          },
        });

        const res = await request(app).get('/earnings/recurring-income');

        expect(res.status).toBe(200);
        expect(res.body[0].sourceAccount).toBeDefined();
        expect(res.body[0].sourceAccount.accountName).toBe('Checking Account');
      });
    });

    describe('PATCH /earnings/recurring-income/:id', () => {
      it('should update recurring income', async () => {
        const income = await prisma.recurringIncome.create({
          data: {
            name: 'Original Name',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          },
        });

        const res = await request(app)
          .patch(`/earnings/recurring-income/${income.id}`)
          .send({
            name: 'Updated Name',
            expectedAmount: 1500,
          });

        expect(res.status).toBe(200);
        expect(res.body.name).toBe('Updated Name');
        expect(res.body.expectedAmount).toBe(1500);
      });

      it('should toggle isActive', async () => {
        const income = await prisma.recurringIncome.create({
          data: {
            name: 'Test',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          },
        });

        const res = await request(app)
          .patch(`/earnings/recurring-income/${income.id}`)
          .send({ isActive: false });

        expect(res.status).toBe(200);
        expect(res.body.isActive).toBe(false);
      });

      it('should return 404 for non-existent id', async () => {
        const res = await request(app)
          .patch('/earnings/recurring-income/non-existent')
          .send({ name: 'Updated' });

        expect(res.status).toBe(404);
      });
    });

    describe('DELETE /earnings/recurring-income/:id', () => {
      it('should delete recurring income', async () => {
        const income = await prisma.recurringIncome.create({
          data: {
            name: 'To Delete',
            expectedAmount: 1000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
          },
        });

        const res = await request(app).delete(
          `/earnings/recurring-income/${income.id}`
        );

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const deleted = await prisma.recurringIncome.findUnique({
          where: { id: income.id },
        });
        expect(deleted).toBeNull();
      });

      it('should return 404 for non-existent id', async () => {
        const res = await request(app).delete(
          '/earnings/recurring-income/non-existent'
        );

        expect(res.status).toBe(404);
      });
    });
  });

  describe('Balance Calculation', () => {
    beforeEach(async () => {
      await prisma.recurringIncome.deleteMany();
      await prisma.earningsSettings.deleteMany();
    });

    describe('GET /earnings/balance', () => {
      it('should calculate real balance from selected labels', async () => {
        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: [bankingLabelId, investmentLabelId].join(',') });

        expect(res.status).toBe(200);
        expect(res.body.realBalance).toBe(60000); // 10000 + 50000
      });

      it('should include credit as negative', async () => {
        const res = await request(app)
          .get('/earnings/balance')
          .query({
            labelIds: [bankingLabelId, creditLabelId].join(','),
          });

        expect(res.status).toBe(200);
        expect(res.body.realBalance).toBe(8000); // 10000 - 2000
      });

      it('should calculate accrued earnings from recurring income', async () => {
        // Create a monthly income with lastPaidDate 15 days ago
        // Use start-of-day to avoid fractional day issues with Math.floor
        const lastPaid = new Date();
        lastPaid.setDate(lastPaid.getDate() - 15);
        lastPaid.setHours(0, 0, 0, 0);

        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 3000, // ~100/day for 30 days
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
            lastPaidDate: lastPaid,
            lastPaidAmount: 3000,
          },
        });

        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: bankingLabelId });

        expect(res.status).toBe(200);
        expect(res.body.accruedEarnings).toBeGreaterThan(0);
        // 15 days * (3000/30) = 1500
        expect(res.body.accruedEarnings).toBeCloseTo(1500, -2);
        expect(res.body.totalBalance).toBe(
          res.body.realBalance + res.body.accruedEarnings
        );
      });

      it('excludes accrued income whose source account is outside the selected labels', async () => {
        // Income lives on the banking account...
        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 3000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
            lastPaidDate: (() => {
              const d = new Date();
              d.setDate(d.getDate() - 15);
              return d;
            })(),
          },
        });

        // ...but we query the INVESTMENT label only → no accrual should leak in.
        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: investmentLabelId });

        expect(res.status).toBe(200);
        expect(res.body.accruedEarnings).toBe(0);
        expect(res.body.totalBalance).toBe(res.body.realBalance);
      });

      it('should cap accrued earnings at expected amount', async () => {
        // Create income with lastPaidDate 45 days ago (more than one period)
        const lastPaid = new Date();
        lastPaid.setDate(lastPaid.getDate() - 45);

        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 3000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
            lastPaidDate: lastPaid,
            lastPaidAmount: 3000,
          },
        });

        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: bankingLabelId });

        expect(res.status).toBe(200);
        // Should be capped at 3000, not 45 * 100 = 4500
        expect(res.body.accruedEarnings).toBeLessThanOrEqual(3000);
      });

      it('should return income breakdown', async () => {
        await prisma.recurringIncome.create({
          data: {
            name: 'Main Job',
            expectedAmount: 5000,
            scheduleType: 'semi-monthly',
            payDay1: 1,
            payDay2: 15,
            sourceAccountId: bankAccountId,
            lastPaidDate: new Date(),
          },
        });

        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: bankingLabelId });

        expect(res.status).toBe(200);
        expect(res.body.incomeBreakdown).toBeDefined();
        expect(res.body.incomeBreakdown.length).toBe(1);
        expect(res.body.incomeBreakdown[0].name).toBe('Main Job');
      });

      it('should use default labels if none specified', async () => {
        // First set default labels
        await request(app)
          .put('/earnings/settings')
          .send({
            selectedLabelIds: [bankingLabelId, investmentLabelId],
          });

        const res = await request(app).get('/earnings/balance');

        expect(res.status).toBe(200);
        expect(res.body.realBalance).toBe(60000);
      });

      it('should handle cold start (no lastPaidDate) by estimating from schedule', async () => {
        // Create income without lastPaidDate - cold start scenario
        await prisma.recurringIncome.create({
          data: {
            name: 'New Salary',
            expectedAmount: 3000,
            scheduleType: 'monthly',
            payDay1: 1,
            sourceAccountId: bankAccountId,
            // No lastPaidDate - cold start
          },
        });

        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: bankingLabelId });

        expect(res.status).toBe(200);
        // Should have some accrued earnings based on estimated days since payday
        expect(res.body.accruedEarnings).toBeGreaterThanOrEqual(0);
        expect(res.body.incomeBreakdown[0].daysSinceLastPay).toBeGreaterThanOrEqual(0);
      });

      it('should return zero balance when no labels selected', async () => {
        const res = await request(app)
          .get('/earnings/balance')
          .query({ labelIds: '' });

        expect(res.status).toBe(200);
        expect(res.body.realBalance).toBe(0);
      });
    });
  });

  describe('Settings', () => {
    beforeEach(async () => {
      await prisma.earningsSettings.deleteMany();
    });

    describe('GET /earnings/settings', () => {
      it('should return empty settings if not configured', async () => {
        const res = await request(app).get('/earnings/settings');

        expect(res.status).toBe(200);
        expect(res.body.selectedLabelIds).toEqual([]);
      });

      it('should return saved settings', async () => {
        await prisma.earningsSettings.create({
          data: {
            selectedLabelIds: JSON.stringify([bankingLabelId, investmentLabelId]),
          },
        });

        const res = await request(app).get('/earnings/settings');

        expect(res.status).toBe(200);
        expect(res.body.selectedLabelIds).toContain(bankingLabelId);
        expect(res.body.selectedLabelIds).toContain(investmentLabelId);
      });
    });

    describe('PUT /earnings/settings', () => {
      it('should save label selection', async () => {
        const res = await request(app)
          .put('/earnings/settings')
          .send({
            selectedLabelIds: [bankingLabelId, creditLabelId],
          });

        expect(res.status).toBe(200);
        expect(res.body.selectedLabelIds).toContain(bankingLabelId);
        expect(res.body.selectedLabelIds).toContain(creditLabelId);

        // Verify persistence
        const settings = await prisma.earningsSettings.findFirst();
        const saved = JSON.parse(settings!.selectedLabelIds);
        expect(saved).toContain(bankingLabelId);
      });

      it('should update existing settings', async () => {
        await prisma.earningsSettings.create({
          data: {
            selectedLabelIds: JSON.stringify([bankingLabelId]),
          },
        });

        const res = await request(app)
          .put('/earnings/settings')
          .send({
            selectedLabelIds: [investmentLabelId],
          });

        expect(res.status).toBe(200);
        expect(res.body.selectedLabelIds).toEqual([investmentLabelId]);

        // Should only have one settings record
        const count = await prisma.earningsSettings.count();
        expect(count).toBe(1);
      });
    });
  });

  describe('Reset Detection', () => {
    beforeEach(async () => {
      await prisma.recurringIncome.deleteMany();
      await prisma.transaction.deleteMany();
    });

    describe('POST /earnings/check-resets', () => {
      it('should detect and reset when matching salary transaction found', async () => {
        // Use dates relative to the current month so getExpectedPayDates generates matching dates
        const now = new Date();
        const lastPaidDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const txnDate = new Date(now.getFullYear(), now.getMonth(), 15);

        // Create recurring income expecting payment around day 15
        const income = await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 5000,
            scheduleType: 'semi-monthly',
            payDay1: 1,
            payDay2: 15,
            sourceAccountId: bankAccountId,
            lastPaidDate: lastPaidDate,
          },
        });

        // Create a matching salary transaction (within 30% tolerance and ±3 days)
        await prisma.transaction.create({
          data: {
            accountId: bankAccountId,
            simpleFinId: `test-salary-${Date.now()}`,
            amount: 4800, // Within 30% of 5000
            description: 'PAYROLL DIRECT DEPOSIT',
            postedAt: txnDate,
          },
        });

        const res = await request(app).post('/earnings/check-resets');

        expect(res.status).toBe(200);
        expect(res.body.resetCount).toBe(1);

        // Verify lastPaidDate was updated
        const updated = await prisma.recurringIncome.findUnique({
          where: { id: income.id },
        });
        expect(updated!.lastPaidDate!.getTime()).toBe(txnDate.getTime());
        expect(updated!.lastPaidAmount).toBe(4800);
      });

      it('should not reset if amount outside tolerance', async () => {
        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 5000,
            scheduleType: 'monthly',
            payDay1: 15,
            sourceAccountId: bankAccountId,
            lastPaidDate: new Date('2026-01-01'),
          },
        });

        // Create transaction with amount outside 30% tolerance
        await prisma.transaction.create({
          data: {
            accountId: bankAccountId,
            simpleFinId: `test-wrong-amount-${Date.now()}`,
            amount: 2000, // Way outside 30% tolerance of 5000
            description: 'SOME DEPOSIT',
            postedAt: new Date('2026-01-15'),
          },
        });

        const res = await request(app).post('/earnings/check-resets');

        expect(res.status).toBe(200);
        expect(res.body.resetCount).toBe(0);
      });

      it('should not reset if date outside window', async () => {
        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 5000,
            scheduleType: 'monthly',
            payDay1: 15,
            sourceAccountId: bankAccountId,
            lastPaidDate: new Date('2026-01-01'),
          },
        });

        // Create transaction outside ±3 day window
        await prisma.transaction.create({
          data: {
            accountId: bankAccountId,
            simpleFinId: `test-wrong-date-${Date.now()}`,
            amount: 5000,
            description: 'PAYROLL',
            postedAt: new Date('2026-01-25'), // 10 days after expected
          },
        });

        const res = await request(app).post('/earnings/check-resets');

        expect(res.status).toBe(200);
        expect(res.body.resetCount).toBe(0);
      });

      it('should flag transactions outside tolerance for review', async () => {
        // Use dates relative to the current month so getExpectedPayDates generates matching dates
        const now = new Date();
        const lastPaidDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const txnDate = new Date(now.getFullYear(), now.getMonth(), 15);

        await prisma.recurringIncome.create({
          data: {
            name: 'Salary',
            expectedAmount: 5000,
            scheduleType: 'monthly',
            payDay1: 15,
            sourceAccountId: bankAccountId,
            lastPaidDate: lastPaidDate,
          },
        });

        // Create transaction with amount far outside tolerance but on expected date
        await prisma.transaction.create({
          data: {
            accountId: bankAccountId,
            simpleFinId: `test-flagged-${Date.now()}`,
            amount: 8000, // Outside 30% but on expected date
            description: 'BONUS PAYROLL',
            postedAt: txnDate,
          },
        });

        const res = await request(app).post('/earnings/check-resets');

        expect(res.status).toBe(200);
        expect(res.body.flaggedForReview.length).toBeGreaterThan(0);
      });

      it('should handle bi-weekly schedule correctly', async () => {
        // Use dates relative to today so getExpectedPayDates generates matching dates
        // Reference date is 14 days ago, next payday aligns with today or very recently
        const now = new Date();
        const refDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 28);
        const lastPaidDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14);
        // The next expected payday is today (14 days after lastPaidDate)
        const nextPayday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        const income = await prisma.recurringIncome.create({
          data: {
            name: 'Bi-Weekly Pay',
            expectedAmount: 2000,
            scheduleType: 'bi-weekly',
            payDay1: 5,
            referenceDate: refDate,
            sourceAccountId: bankAccountId,
            lastPaidDate: lastPaidDate,
          },
        });

        // Create matching transaction on next expected payday
        await prisma.transaction.create({
          data: {
            accountId: bankAccountId,
            simpleFinId: `test-biweekly-${Date.now()}`,
            amount: 2000,
            description: 'PAYROLL',
            postedAt: nextPayday,
          },
        });

        const res = await request(app).post('/earnings/check-resets');

        expect(res.status).toBe(200);
        expect(res.body.resetCount).toBe(1);
      });
    });
  });

  describe('AI Income Detection', () => {
    beforeEach(async () => {
      await prisma.transaction.deleteMany();
    });

    describe('POST /earnings/detect-income', () => {
      it('should detect recurring income patterns from transactions', async () => {
        // Create recurring income-like transactions.
        // Use dates relative to now so they stay inside detect-income's
        // 6-month lookback window regardless of when the suite runs.
        const DAY_MS = 24 * 60 * 60 * 1000;
        const now = Date.now();
        const dates = [
          new Date(now - 42 * DAY_MS),
          new Date(now - 28 * DAY_MS),
          new Date(now - 14 * DAY_MS),
          new Date(now),
        ];

        for (const date of dates) {
          await prisma.transaction.create({
            data: {
              accountId: bankAccountId,
              simpleFinId: `payroll-${date.getTime()}`,
              amount: 5000,
              description: 'ACME CORP PAYROLL DIRECT DEP',
              postedAt: date,
            },
          });
        }

        const res = await request(app)
          .post('/earnings/detect-income')
          .send({ labelIds: [bankingLabelId] });

        expect(res.status).toBe(200);
        expect(res.body.candidates).toBeDefined();
        expect(res.body.candidates.length).toBeGreaterThan(0);

        const candidate = res.body.candidates[0];
        expect(candidate.name).toBeDefined();
        expect(candidate.expectedAmount).toBeCloseTo(5000);
        // Algorithm may detect as semi-monthly or bi-weekly since ~14 day gaps
        expect(['semi-monthly', 'bi-weekly']).toContain(candidate.scheduleType);
        // payDay1 must be a valid day-of-month so the candidate can be saved
        // via POST /recurring-income (which rejects payDay1 < 1).
        expect(candidate.payDay1).toBeGreaterThanOrEqual(1);
        expect(candidate.payDay1).toBeLessThanOrEqual(31);
        // A detected candidate must round-trip through the create endpoint.
        const created = await request(app)
          .post('/earnings/recurring-income')
          .send({
            name: candidate.name,
            expectedAmount: candidate.expectedAmount,
            scheduleType: candidate.scheduleType,
            payDay1: candidate.payDay1,
            payDay2: candidate.payDay2 ?? undefined,
            referenceDate: candidate.referenceDate ?? undefined,
            sourceAccountId: candidate.sourceAccountId,
          });
        expect(created.status).toBe(201);
      });

      it('should only analyze banking accounts', async () => {
        // Create transaction in investment account (should be ignored)
        await prisma.transaction.create({
          data: {
            accountId: investmentAccountId,
            simpleFinId: `dividend-${Date.now()}`,
            amount: 100,
            description: 'DIVIDEND',
            postedAt: new Date(),
          },
        });

        const res = await request(app)
          .post('/earnings/detect-income')
          .send({ labelIds: [investmentLabelId] });

        expect(res.status).toBe(200);
        // Should not detect investment dividends as salary
        expect(res.body.candidates.length).toBe(0);
      });
    });
  });
});
