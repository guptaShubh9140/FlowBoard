import "dotenv/config";
import { prisma } from "../config/database";
import { z } from "zod";

async function main() {
  const deliveries = prisma.notificationDelivery;
  if (process.argv[2] === "retry") {
    const id = z.uuid().parse(process.argv[3]);
    const result = await deliveries.updateMany({
      where: { id, failedAt: { not: null }, completedAt: null },
      data: { queuedAt: null, failedAt: null, lastError: null, attempts: 0 },
    });
    if (!result.count) throw new Error("Failed delivery not found");
    console.log("Delivery scheduled for retry", id);
    return;
  }
  const [pending, completed, failed, recentFailures] = await Promise.all([
    deliveries.count({ where: { completedAt: null, failedAt: null } }),
    deliveries.count({ where: { completedAt: { not: null } } }),
    deliveries.count({ where: { failedAt: { not: null } } }),
    deliveries.findMany({ where: { failedAt: { not: null } }, orderBy: { failedAt: "desc" },
      take: 20, select: { id: true, attempts: true, failedAt: true, lastError: true } }),
  ]);
  console.log({ pending, completed, failed, recentFailures });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
