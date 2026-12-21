import { Prisma } from "../generated/prisma/client";

export async function queueInboxRefresh(tx: Prisma.TransactionClient, users: Iterable<string>) {
  const recipients = [...new Set(users)];
  if (recipients.length) {
    await tx.notificationDelivery.createMany({ data: recipients.map(userId => ({ userId })) });
  }
}
