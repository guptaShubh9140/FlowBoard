import { createHash } from "node:crypto";

export function jobNamespace() {
  return createHash("sha256").update(process.env.DATABASE_URL || "").digest("hex").slice(0, 24);
}
export function deliveryChannel() {
  return "flowboard:delivery:" + jobNamespace();
}
