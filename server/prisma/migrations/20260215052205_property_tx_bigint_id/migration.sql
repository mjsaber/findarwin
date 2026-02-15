/*
  Warnings:

  - The primary key for the `PropertyTransaction` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to alter the column `id` on the `PropertyTransaction` table. The data in that column could be lost. The data in that column will be cast from `String` to `BigInt`.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_PropertyTransaction" (
    "id" BIGINT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "type" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_PropertyTransaction" ("amount", "createdAt", "date", "description", "id", "party", "property", "type") SELECT "amount", "createdAt", "date", "description", "id", "party", "property", "type" FROM "PropertyTransaction";
DROP TABLE "PropertyTransaction";
ALTER TABLE "new_PropertyTransaction" RENAME TO "PropertyTransaction";
CREATE INDEX "PropertyTransaction_date_idx" ON "PropertyTransaction"("date");
CREATE INDEX "PropertyTransaction_property_idx" ON "PropertyTransaction"("property");
CREATE INDEX "PropertyTransaction_party_idx" ON "PropertyTransaction"("party");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
