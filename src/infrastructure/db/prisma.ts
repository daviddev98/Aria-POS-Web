import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const VERCEL_TMP_DB_PATH = "/tmp/aria-demo.db";

/**
 * En Vercel Serverless el directorio de despliegue (/var/task) es de solo lectura.
 * Copia la base semilla generada en el build (prisma/demo-seed.db) a /tmp/aria-demo.db
 * para que las operaciones de lectura/escritura del MVP demo funcionen sin DB externa.
 */
function resolveRuntimeDatabaseUrl(): string | undefined {
  if (process.env.VERCEL !== "1") {
    return process.env.DATABASE_URL;
  }

  // Si en el futuro se configura una URL externa no-SQLite, respetarla
  const configuredUrl = process.env.DATABASE_URL;
  if (configuredUrl && !configuredUrl.startsWith("file:")) {
    return configuredUrl;
  }

  if (!fs.existsSync(VERCEL_TMP_DB_PATH)) {
    const candidatePaths = [
      path.join(process.cwd(), "prisma", "demo-seed.db"),
      path.resolve(process.cwd(), "demo-seed.db"),
    ];
    const sourcePath = candidatePaths.find((candidate) => fs.existsSync(candidate));
    if (sourcePath) {
      fs.copyFileSync(sourcePath, VERCEL_TMP_DB_PATH);
      try {
        fs.chmodSync(VERCEL_TMP_DB_PATH, 0o666);
      } catch {
        // Ignorar si chmod no aplica en el entorno actual
      }
    }
  }

  return `file:${VERCEL_TMP_DB_PATH}`;
}

function createPrismaClient(): PrismaClient {
  const runtimeUrl = resolveRuntimeDatabaseUrl();
  return new PrismaClient({
    ...(runtimeUrl ? { datasources: { db: { url: runtimeUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
