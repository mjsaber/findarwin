-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "categorizedAt" DATETIME;
ALTER TABLE "Transaction" ADD COLUMN "category" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "categoryConf" REAL;

-- CreateIndex
CREATE INDEX "Transaction_category_idx" ON "Transaction"("category");
