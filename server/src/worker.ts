import "dotenv/config";
import { prisma } from "./config/database";
import { startJobs } from "./jobs/runner";

async function main() {
  await prisma.$connect();
  const jobs = startJobs();
  async function shutdown() {
    await jobs.close();
    await prisma.$disconnect();
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  await jobs.ready;
  console.log("FlowBoard notification worker ready");
}

main().catch(error => {
  console.error("Worker startup failed", error.message);
  process.exit(1);
});
