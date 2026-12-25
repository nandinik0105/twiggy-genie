ALTER TABLE "Chat" ADD COLUMN "lastOrderId" TEXT;
CREATE INDEX "Chat_lastOrderId_idx" ON "Chat"("lastOrderId");
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_lastOrderId_fkey"
    FOREIGN KEY ("lastOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
