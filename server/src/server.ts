import "dotenv/config";

import { createFlowServer } from "./realtime/server";
import { prisma } from "./config/database";

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await prisma.$connect();

    console.log("Database connected successfully");

    const userCount = await prisma.user.count();

    console.log(`Users in database: ${userCount}`);

    const { http, ready } = createFlowServer();
    await ready;
    http.listen(PORT, () => {
      console.log(`FlowBoard server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exit(1);
  }
}

startServer();

