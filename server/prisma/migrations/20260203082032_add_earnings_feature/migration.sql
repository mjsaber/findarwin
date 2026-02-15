-- CreateTable
CREATE TABLE "RecurringIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "expectedAmount" REAL NOT NULL,
    "scheduleType" TEXT NOT NULL,
    "payDay1" INTEGER NOT NULL,
    "payDay2" INTEGER,
    "referenceDate" DATETIME,
    "sourceAccountId" TEXT NOT NULL,
    "lastPaidDate" DATETIME,
    "lastPaidAmount" REAL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecurringIncome_sourceAccountId_fkey" FOREIGN KEY ("sourceAccountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EarningsSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "selectedLabelIds" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "RecurringIncome_sourceAccountId_idx" ON "RecurringIncome"("sourceAccountId");

-- CreateIndex
CREATE INDEX "RecurringIncome_isActive_idx" ON "RecurringIncome"("isActive");
