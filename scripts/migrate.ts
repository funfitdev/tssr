/**
 * migrate — golang-migrate compatible runner using bun:sqlite
 *
 * Reads sequential migration files from ./migrations/
 * Tracks applied versions in schema_migrations (same schema as golang-migrate).
 *
 * Usage:
 *   bun run db:migrate           # apply all pending up migrations
 *   bun run db:rollback          # roll back the latest migration
 *   bun run db:version           # print current version
 *   bun run db:create <name>     # create a new migration pair
 */

import { Database } from "bun:sqlite";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DB_PATH = process.env.DATABASE_URL ?? "db.sqlite3";
const MIGRATIONS_DIR = "migrations";

// ─── Init DB ─────────────────────────────────────────────────────────────────

const db = new Database(DB_PATH, { create: true, strict: true });
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA foreign_keys = ON");

db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER NOT NULL PRIMARY KEY,
        dirty   INTEGER NOT NULL DEFAULT 0
    )
`);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function listMigrations(): { version: number; name: string }[] {
	const files = readdirSync(MIGRATIONS_DIR).filter((f) =>
		f.endsWith(".up.sql"),
	);
	return files
		.map((f) => {
			const match = /^(\d+)_(.+)\.up\.sql$/.exec(f);
			if (!match) return null;
			return { version: Number(match[1]), name: match[2] };
		})
		.filter((x): x is { version: number; name: string } => x !== null)
		.sort((a, b) => a.version - b.version);
}

function currentVersion(): { version: number; dirty: boolean } | null {
	const row = db
		.query<{ version: number; dirty: number }, []>(
			"SELECT version, dirty FROM schema_migrations ORDER BY version DESC LIMIT 1",
		)
		.get();
	if (!row) return null;
	return { version: row.version, dirty: Boolean(row.dirty) };
}

function runSql(sql: string): void {
	// bun:sqlite doesn't support multiple statements in one run() call;
	// split on semicolons (respecting empty lines and comments is enough here)
	const statements = sql
		.split(";")
		.map((s) => s.trim())
		.filter((s) => s.length > 0 && !s.startsWith("--"));
	for (const stmt of statements) {
		db.run(stmt);
	}
}

// ─── Commands ─────────────────────────────────────────────────────────────────

function cmdUp(): void {
	const all = listMigrations();
	const cur = currentVersion();

	if (cur?.dirty) {
		console.error(
			`✗ Database is dirty at version ${cur.version}. Fix manually.`,
		);
		process.exit(1);
	}

	const pending = all.filter((m) => !cur || m.version > cur.version);

	if (pending.length === 0) {
		console.log("✓ No pending migrations.");
		return;
	}

	for (const m of pending) {
		const file = join(
			MIGRATIONS_DIR,
			`${String(m.version).padStart(6, "0")}_${m.name}.up.sql`,
		);
		console.log(`Applying ${file}…`);

		// Mark dirty before running (golang-migrate convention)
		db.run(
			"INSERT OR REPLACE INTO schema_migrations (version, dirty) VALUES (?, 1)",
			[m.version],
		);

		const sql = readFileSync(file, "utf8");
		runSql(sql);

		// Mark clean after success
		db.run("UPDATE schema_migrations SET dirty = 0 WHERE version = ?", [
			m.version,
		]);
		console.log(`  ✓ ${m.version} applied`);
	}
}

function cmdDown(steps = 1): void {
	const all = listMigrations();
	const cur = currentVersion();

	if (!cur) {
		console.log("✓ No migrations applied.");
		return;
	}
	if (cur.dirty) {
		console.error(
			`✗ Database is dirty at version ${cur.version}. Fix manually.`,
		);
		process.exit(1);
	}

	// Find the last N applied versions in descending order
	const applied = db
		.query<{ version: number }, [number]>(
			"SELECT version FROM schema_migrations ORDER BY version DESC LIMIT ?",
		)
		.all(steps);

	for (const { version } of applied) {
		const m = all.find((x) => x.version === version);
		if (!m) {
			console.error(`✗ No migration file found for version ${version}`);
			process.exit(1);
		}
		const file = join(
			MIGRATIONS_DIR,
			`${String(version).padStart(6, "0")}_${m.name}.down.sql`,
		);
		console.log(`Rolling back ${file}…`);

		db.run(
			"INSERT OR REPLACE INTO schema_migrations (version, dirty) VALUES (?, 1)",
			[version],
		);

		const sql = readFileSync(file, "utf8");
		runSql(sql);

		db.run("DELETE FROM schema_migrations WHERE version = ?", [version]);
		console.log(`  ✓ ${version} rolled back`);
	}
}

function cmdVersion(): void {
	const cur = currentVersion();
	if (!cur) {
		console.log("No migrations applied yet.");
	} else {
		console.log(
			`Version: ${cur.version}${cur.dirty ? " (dirty — apply/rollback failed mid-way)" : ""}`,
		);
	}
}

function cmdCreate(name: string): void {
	const all = listMigrations();
	const next = (all[all.length - 1]?.version ?? 0) + 1;
	const padded = String(next).padStart(6, "0");
	const slug = name.toLowerCase().replace(/\s+/g, "_");

	const upPath = join(MIGRATIONS_DIR, `${padded}_${slug}.up.sql`);
	const downPath = join(MIGRATIONS_DIR, `${padded}_${slug}.down.sql`);

	writeFileSync(upPath, `-- Migration: ${slug}\n`);
	writeFileSync(downPath, `-- Rollback: ${slug}\n`);

	console.log(`Created:\n  ${upPath}\n  ${downPath}`);
}

// ─── CLI dispatch ─────────────────────────────────────────────────────────────

const [, , cmd, ...args] = process.argv;

switch (cmd) {
	case "up":
		cmdUp();
		break;
	case "down":
		cmdDown(Number(args[0] ?? "1"));
		break;
	case "version":
		cmdVersion();
		break;
	case "create":
		if (!args[0]) {
			console.error("Usage: bun run db:create <migration_name>");
			process.exit(1);
		}
		cmdCreate(args.join(" "));
		break;
	default:
		console.error("Commands: up | down [n] | version | create <name>");
		process.exit(1);
}
