import type { OrderStatus, Prisma } from "@prisma/client";
import { db, transaction } from "./config.js";
import { AppError } from "./errors.js";

const titles: Record<OrderStatus, string> = {
  PLACED: "Order placed", ACCEPTED: "Restaurant accepted your order", PREPARING: "Your food is being prepared",
  OUT_FOR_DELIVERY: "Your order is out for delivery", DELIVERED: "Your order was delivered", CANCELLED: "Your order was cancelled"
};

export async function recordOrderEvents(tx: Prisma.TransactionClient, order: { id: string; userId: string; restaurantName: string; groupId: string | null },
  events: { status: OrderStatus; at: Date }[]) {
  const recipients = order.groupId ? await tx.groupMember.findMany({
    where: { groupId: order.groupId }, select: { userId: true }
  }) : [{ userId: order.userId }];
  await tx.notification.createMany({
    data: recipients.flatMap(({ userId }) => events.map(({ status, at }) => ({ userId, orderId: order.id, type: status, title: titles[status],
      message: (order.groupId ? "Simulated group delivery · " : "Simulated delivery · ") + order.restaurantName, createdAt: at }))),
    skipDuplicates: true
  });
}

export async function listNotifications(userId: string) {
  return transaction(async tx => {
    const notifications = await tx.notification.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 30, select: { id: true, orderId: true, type: true, title: true, message: true, createdAt: true, readAt: true,
        order: { select: { groupId: true } } } });
    const unread = await tx.notification.count({ where: { userId, readAt: null } });
    return { notifications: notifications.map(({ order, ...entry }) => ({ ...entry, ...(order.groupId ? { groupId: order.groupId } : {}) })), unread };
  });
}

export async function markNotificationsRead(userId: string, id?: string) {
  const result = await db.notification.updateMany({ where: { userId, id, readAt: null }, data: { readAt: new Date() } });
  if (id && !result.count && !await db.notification.findFirst({ where: { id, userId }, select: { id: true } })) {
    throw new AppError("NOT_FOUND", "Notification was not found.", 404);
  }
}
