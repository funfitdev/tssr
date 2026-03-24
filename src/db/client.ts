import { Database } from "bun:sqlite";

let _db: Database | null = null;

export function getDb(): Database {
	if (!_db) {
		_db = new Database(process.env.DATABASE_URL ?? "db.sqlite3", {
			strict: true,
			create: true,
		});
		_db.run("PRAGMA journal_mode = WAL");
		_db.run("PRAGMA foreign_keys = ON");
		_db.run("PRAGMA synchronous = NORMAL");
	}
	return _db;
}
