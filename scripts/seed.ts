/**
 * seed — creates a superuser for local development.
 * Run with:  bun run db:seed
 *
 * Skips if a user with the same username already exists.
 */

import { Database } from "bun:sqlite";

const DB_PATH = process.env.DATABASE_URL ?? "db.sqlite3";
const USERNAME = process.env.ADMIN_USER ?? "admin";
const PASSWORD = process.env.ADMIN_PASS ?? "admin1234";
const EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.com";

const db = new Database(DB_PATH, { strict: true });
db.run("PRAGMA foreign_keys = ON");

const existing = db
	.query<{ id: number }, [string]>(
		"SELECT id FROM admin_users WHERE username = ?",
	)
	.get(USERNAME);

if (existing) {
	console.log(
		`User "${USERNAME}" already exists (id=${existing.id}). Skipping.`,
	);
	process.exit(0);
}

const hash = await Bun.password.hash(PASSWORD);
const result = db
	.query<{ id: number }, [string, string, string]>(
		`INSERT INTO admin_users (username, email, password, is_superuser, is_active)
         VALUES (?, ?, ?, 1, 1) RETURNING id`,
	)
	.get(USERNAME, EMAIL, hash);

console.log(
	`✓ Superuser created: ${USERNAME} / ${PASSWORD} (id=${result?.id})`,
);
console.log("  Change the password after first login!");
