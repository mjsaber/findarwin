/*
  Warnings:

  - You are about to drop the column `mask` on the `Account` table. All the data in the column will be lost.
  - You are about to drop the column `plaidAccessToken` on the `Account` table. All the data in the column will be lost.
  - You are about to drop the column `plaidItemId` on the `Account` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "simpleFinId" TEXT,
    "institutionName" TEXT,
    "accountName" TEXT,
    "type" TEXT,
    "balance" REAL,
    "currency" TEXT,
    "lastUpdated" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Account" ("accountName", "balance", "createdAt", "id", "institutionName", "lastUpdated", "type", "updatedAt", "userId") SELECT "accountName", "balance", "createdAt", "id", "institutionName", "lastUpdated", "type", "updatedAt", "userId" FROM "Account";
DROP TABLE "Account";
ALTER TABLE "new_Account" RENAME TO "Account";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
