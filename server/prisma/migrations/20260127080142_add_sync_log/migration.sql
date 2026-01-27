-- CreateTable
CREATE TABLE "SyncLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "success" BOOLEAN NOT NULL,
    "accountsUpdated" INTEGER,
    "historyRecordsCreated" INTEGER,
    "transactionsCreated" INTEGER,
    "error" TEXT,
    "trigger" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
