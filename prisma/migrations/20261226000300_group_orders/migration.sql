-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "groupId" TEXT,
ALTER COLUMN "confirmationHash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "GroupOrder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "budgetPaise" INTEGER NOT NULL,
    "restrictions" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "inviteHash" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("groupId","userId")
);

-- CreateTable
CREATE TABLE "GroupItem" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dishId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "GroupItem_pkey" PRIMARY KEY ("groupId","userId","dishId")
);

-- CreateTable
CREATE TABLE "GroupConfirmation" (
    "hash" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "snapshot" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "GroupConfirmation_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupOrder_inviteHash_key" ON "GroupOrder"("inviteHash");

-- CreateIndex
CREATE INDEX "GroupOrder_hostId_createdAt_idx" ON "GroupOrder"("hostId", "createdAt");

-- CreateIndex
CREATE INDEX "GroupMember_userId_groupId_idx" ON "GroupMember"("userId", "groupId");

-- CreateIndex
CREATE INDEX "GroupConfirmation_groupId_expiresAt_idx" ON "GroupConfirmation"("groupId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_groupId_key" ON "Order"("groupId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupOrder" ADD CONSTRAINT "GroupOrder_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupOrder" ADD CONSTRAINT "GroupOrder_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupItem" ADD CONSTRAINT "GroupItem_groupId_userId_fkey" FOREIGN KEY ("groupId", "userId") REFERENCES "GroupMember"("groupId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupItem" ADD CONSTRAINT "GroupItem_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupConfirmation" ADD CONSTRAINT "GroupConfirmation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A simulated order comes from exactly one checkout flow.
ALTER TABLE "Order" ADD CONSTRAINT "Order_checkout_source_check"
    CHECK (("confirmationHash" IS NULL) <> ("groupId" IS NULL));
ALTER TABLE "GroupItem" ADD CONSTRAINT "GroupItem_quantity_check" CHECK ("quantity" BETWEEN 1 AND 50);
ALTER TABLE "GroupOrder" ADD CONSTRAINT "GroupOrder_budget_check" CHECK ("budgetPaise" > 0);
ALTER TABLE "GroupConfirmation" ADD CONSTRAINT "GroupConfirmation_stage_check" CHECK ("stage" IN (1, 2));
