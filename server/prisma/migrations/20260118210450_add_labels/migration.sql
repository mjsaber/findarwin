/*
  Warnings:

  - You are about to drop the column `includeInCharts` on the `Account` table. All the data in the column will be lost.
  - You are about to drop the column `isLiability` on the `Account` table. All the data in the column will be lost.

*/
-- CreateTable
CREATE TABLE "Label" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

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
    "labelId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Account_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "Label" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Account" ("accountName", "balance", "createdAt", "currency", "id", "institutionName", "lastUpdated", "simpleFinId", "type", "updatedAt", "userId") SELECT "accountName", "balance", "createdAt", "currency", "id", "institutionName", "lastUpdated", "simpleFinId", "type", "updatedAt", "userId" FROM "Account";
DROP TABLE "Account";
ALTER TABLE "new_Account" RENAME TO "Account";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Label_name_key" ON "Label"("name");
