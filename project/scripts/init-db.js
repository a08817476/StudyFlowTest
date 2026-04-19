/**
 * FILE: init-db.js
 * Purpose: Initialize (create) all required tables in an existing PostgreSQL database.
 *
 * How it connects:
 * - Prefer environment variables supported by node-postgres: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE
 * - If none of those are set, falls back to the project's default pool from `server/db.js`
 *
 * Usage:
 *   cd project
 *   node scripts/init-db.js
 *   # or
 *   npm run db:init
 */

const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

function hasPgEnv() {
  const keys = ["PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "DATABASE_URL"];
  return keys.some((k) => Boolean(process.env[k] && String(process.env[k]).trim()));
}

function getPool() {
  if (hasPgEnv()) {
    // node-postgres will read all connection info from the environment automatically
    return new Pool();
  }

  // Fallback: use the same pool config as the app uses.
  // NOTE: This expects `server/db.js` to be configured for your local database.
  // eslint-disable-next-line global-require
  return require(path.join(__dirname, "..", "server", "db.js"));
}

function splitSqlStatements(sqlText) {
  // Minimal splitter that ignores semicolons inside single-quoted strings and dollar-quoted blocks.
  // Our schema.sql is simple, but this avoids common footguns.
  const statements = [];
  let current = "";
  let inSingleQuote = false;
  let dollarTag = null; // e.g. "$$" or "$tag$"

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    // Start/end of line comment
    if (!inSingleQuote && !dollarTag && ch === "-" && next === "-") {
      // Consume until newline
      current += ch;
      i += 1;
      while (i + 1 < sqlText.length && sqlText[i + 1] !== "\n") {
        current += sqlText[i + 1];
        i += 1;
      }
      continue;
    }

    // Toggle single-quote (ignore escaped '')
    if (!dollarTag && ch === "'") {
      if (inSingleQuote && next === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }

    // Detect dollar-quoted block start/end (e.g. $$ ... $$ or $tag$ ... $tag$)
    if (!inSingleQuote && ch === "$") {
      const rest = sqlText.slice(i);
      const m = rest.match(/^\$[A-Za-z0-9_]*\$/);
      if (m) {
        const tag = m[0];
        if (!dollarTag) {
          dollarTag = tag;
        } else if (dollarTag === tag) {
          dollarTag = null;
        }
        current += tag;
        i += tag.length - 1;
        continue;
      }
    }

    // Statement terminator
    if (!inSingleQuote && !dollarTag && ch === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function main() {
  const schemaPath = path.join(__dirname, "..", "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  const statements = splitSqlStatements(schemaSql);

  if (!statements.length) {
    throw new Error(`No SQL statements found in ${schemaPath}`);
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (let i = 0; i < statements.length; i += 1) {
      const stmt = statements[i];
      // Keep output short but useful.
      // eslint-disable-next-line no-console
      console.log(`[db:init] ${i + 1}/${statements.length} ${stmt.split(/\r?\n/, 1)[0].slice(0, 80)}...`);
      // eslint-disable-next-line no-await-in-loop
      await client.query(stmt);
    }

    await client.query("COMMIT");
    // eslint-disable-next-line no-console
    console.log("[db:init] OK: tables are ready.");
  } catch (err) {
    await client.query("ROLLBACK");
    // eslint-disable-next-line no-console
    console.error("[db:init] FAILED:", err && err.message ? err.message : err);
    process.exitCode = 1;
  } finally {
    client.release();
    // If we used the shared pool from server/db.js, it still supports end().
    if (typeof pool.end === "function") {
      await pool.end();
    }
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("[db:init] FATAL:", err && err.message ? err.message : err);
  process.exitCode = 1;
});

