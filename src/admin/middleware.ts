import { getDb } from "#/db/client";
import type { AdminUserRow } from "#/db/types";

export interface AdminSession {
	user: AdminUserRow;
}

const SESSION_COOKIE = "admin_sid";
const SESSION_TTL_HOURS = 8;

// ─── Cookie parsing ───────────────────────────────────────────────────────────

function parseCookies(header: string): Record<string, string> {
	return Object.fromEntries(
		header
			.split(";")
			.map((c) => c.trim().split("="))
			.filter((p) => p.length >= 2)
			.map(([k, ...rest]) => [k, decodeURIComponent(rest.join("="))]),
	);
}

// ─── Session lookup ───────────────────────────────────────────────────────────

export function getSession(request: Request): AdminSession | null {
	const cookies = parseCookies(request.headers.get("cookie") ?? "");
	const sid = cookies[SESSION_COOKIE];
	if (!sid) return null;

	const db = getDb();
	const row = db
		.query<AdminUserRow & { uid: number }, [string, string]>(
			`SELECT u.id AS uid, u.username, u.email, u.password,
                    u.is_active, u.is_superuser, u.first_name, u.last_name,
                    u.created_at, u.last_login
             FROM admin_sessions s
             JOIN admin_users u ON u.id = s.user_id
             WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1`,
		)
		.get(sid, new Date().toISOString());

	if (!row) return null;

	const user: AdminUserRow = {
		id: row.uid,
		username: row.username,
		email: row.email,
		password: row.password,
		is_active: row.is_active,
		is_superuser: row.is_superuser,
		first_name: row.first_name,
		last_name: row.last_name,
		created_at: row.created_at,
		last_login: row.last_login,
	};
	return { user };
}

export function getSessionId(request: Request): string | null {
	const cookies = parseCookies(request.headers.get("cookie") ?? "");
	return cookies[SESSION_COOKIE] ?? null;
}

// ─── Session creation / destruction ──────────────────────────────────────────

export function createSession(userId: number): string {
	const sid = crypto.randomUUID().replace(/-/g, "");
	const expiresAt = new Date(
		Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000,
	).toISOString();
	getDb().run(
		"INSERT INTO admin_sessions (id, user_id, expires_at) VALUES (?, ?, ?)",
		[sid, userId, expiresAt],
	);
	return sid;
}

export function destroySession(sid: string): void {
	getDb().run("DELETE FROM admin_sessions WHERE id = ?", [sid]);
}

export function sessionCookie(sid: string): string {
	return `${SESSION_COOKIE}=${sid}; Path=/admin; HttpOnly; SameSite=Strict`;
}

export function clearSessionCookie(): string {
	return `${SESSION_COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0`;
}

// ─── Auth guard ───────────────────────────────────────────────────────────────

export function requireAuth(request: Request): AdminSession | Response {
	const session = getSession(request);
	if (!session) {
		const returnTo = encodeURIComponent(new URL(request.url).pathname);
		return Response.redirect(`/admin/login?next=${returnTo}`, 302);
	}
	return session;
}
