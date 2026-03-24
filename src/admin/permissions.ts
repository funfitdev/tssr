import { getDb } from "#/db/client";
import type { AdminUserRow } from "#/db/types";

export type PermAction = "view" | "add" | "change" | "delete";

export function hasPerm(
	user: AdminUserRow,
	resource: string,
	action: PermAction,
): boolean {
	if (user.is_superuser) return true;
	if (!user.is_active) return false;

	const db = getDb();

	const direct = db
		.query<{ id: number }, [number, string, string]>(
			`SELECT p.id FROM admin_permissions p
             JOIN admin_user_permissions up ON up.permission_id = p.id
             WHERE up.user_id = ? AND p.resource = ? AND p.action = ?
             LIMIT 1`,
		)
		.get(user.id, resource, action);
	if (direct) return true;

	const group = db
		.query<{ id: number }, [number, string, string]>(
			`SELECT p.id FROM admin_permissions p
             JOIN admin_group_permissions gp ON gp.permission_id = p.id
             JOIN admin_user_groups ug        ON ug.group_id = gp.group_id
             WHERE ug.user_id = ? AND p.resource = ? AND p.action = ?
             LIMIT 1`,
		)
		.get(user.id, resource, action);
	return Boolean(group);
}

export function ensurePermissions(resource: string): void {
	const db = getDb();
	for (const action of ["view", "add", "change", "delete"] as PermAction[]) {
		db.run(
			"INSERT OR IGNORE INTO admin_permissions (resource, action) VALUES (?, ?)",
			[resource, action],
		);
	}
}
