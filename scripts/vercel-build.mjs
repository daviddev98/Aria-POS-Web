import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const prismaDir = path.join(rootDir, "prisma");
const demoDbBase = path.join(prismaDir, "demo-seed.db");

// Limpiar restos previos de demo-seed.db antes de regenerarla
for (const suffix of ["", "-journal", "-shm", "-wal"]) {
  const filePath = `${demoDbBase}${suffix}`;
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

const buildEnv = {
  ...process.env,
  DATABASE_URL: "file:./demo-seed.db",
};

function run(command) {
  console.log(`\n> ${command}`);
  execSync(command, {
    cwd: rootDir,
    env: buildEnv,
    stdio: "inherit",
  });
}

run("pnpm exec prisma generate");
run("pnpm exec prisma migrate deploy");
run("pnpm exec tsx prisma/seed.ts");
run("pnpm exec next build");
