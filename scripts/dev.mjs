import "dotenv/config";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isPortOpen(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

function runCommand(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function ensureDatabaseExists(pg, dbName) {
  const client = pg.getPgClient("postgres", "127.0.0.1");
  await client.connect();
  try {
    const res = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName]
    );
    if (res.rowCount === 0) {
      await pg.createDatabase(dbName);
    }
  } finally {
    await client.end();
  }
}

async function startEmbeddedDbIfNeeded() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error("DATABASE_URL is not set. Please configure .env.");
  }

  const parsed = new URL(dbUrl);
  const host = parsed.hostname || "localhost";
  const port = Number(parsed.port || 5432);
  const user = decodeURIComponent(parsed.username || "postgres");
  const password = decodeURIComponent(parsed.password || "password");
  const dbName = parsed.pathname.replace(/^\//, "") || "postgres";

  if (!LOCAL_HOSTS.has(host)) {
    return null;
  }

  // Reuse an already-running PostgreSQL server on the target port.
  if (await isPortOpen("127.0.0.1", port)) {
    return null;
  }

  const databaseDir = path.resolve(".pgdata");
  const pgVersionFile = path.join(databaseDir, "PG_VERSION");
  const pidFile = path.join(databaseDir, "postmaster.pid");

  // Port is closed, so any leftover pid file is stale from an ungraceful exit.
  if (fs.existsSync(pidFile)) {
    fs.unlinkSync(pidFile);
  }

  const pg = new EmbeddedPostgres({
    databaseDir,
    user,
    password,
    port,
    persistent: true,
    onLog: () => {},
  });

  if (!fs.existsSync(pgVersionFile)) {
    console.log("Initializing local PostgreSQL cluster in .pgdata...");
    await pg.initialise();
  }

  console.log(`Starting local PostgreSQL on port ${port}...`);
  await pg.start();

  try {
    await ensureDatabaseExists(pg, dbName);

    console.log("Syncing Prisma schema...");
    const prismaBin = path.resolve("node_modules/prisma/build/index.js");
    await runCommand(
      process.execPath,
      [prismaBin, "db", "push", "--skip-generate"],
      { ...process.env, CHECKPOINT_DISABLE: "1" }
    );
  } catch (err) {
    await pg.stop().catch(() => {});
    throw err;
  }

  return pg;
}

async function stopPostgres(pg) {
  if (!pg) return;
  await Promise.race([
    pg.stop().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
}

async function main() {
  const pg = await startEmbeddedDbIfNeeded();
  if (process.argv.includes("--db-only")) {
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    try {
      const count = await prisma.user.count();
      console.log(`Prisma verification passed (User count: ${count}).`);
    } finally {
      await prisma.$disconnect();
      await stopPostgres(pg);
    }
    process.exit(0);
  }

  const nextBin = path.resolve("node_modules/next/dist/bin/next");
  const nextArgs = [nextBin, "dev", ...process.argv.slice(2)];
  const nextProc = spawn(process.execPath, nextArgs, { stdio: "inherit" });

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    if (!nextProc.killed) {
      nextProc.kill(signal);
    }
    await stopPostgres(pg);
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  nextProc.on("exit", async (code) => {
    if (!stopping) {
      await stopPostgres(pg);
    }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
