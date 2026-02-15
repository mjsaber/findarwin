-- CreateTable
CREATE TABLE "PropertyTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "type" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "paid" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "PropertyTransaction_date_idx" ON "PropertyTransaction"("date");

-- CreateIndex
CREATE INDEX "PropertyTransaction_property_idx" ON "PropertyTransaction"("property");

-- CreateIndex
CREATE INDEX "PropertyTransaction_party_idx" ON "PropertyTransaction"("party");

-- CreateIndex
CREATE INDEX "PropertyTransaction_date_type_party_property_description_idx" ON "PropertyTransaction"("date", "type", "party", "property", "description");
