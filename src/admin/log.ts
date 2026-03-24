import { getDb } from "#/db/client";

export function logAdd(
	userId: number,
	resource: string,
	objectId: string,
	objectRepr: string,
): void {
	getDb().run(
		`INSERT INTO admin_log (user_id, resource, object_id, object_repr, action)
         VALUES (?, ?, ?, ?, 'add')`,
		[userId, resource, objectId, objectRepr],
	);
}

export function logChange(
	userId: number,
	resource: string,
	objectId: string,
	objectRepr: string,
	changedFields: string[],
): void {
	getDb().run(
		`INSERT INTO admin_log (user_id, resource, object_id, object_repr, action, changed_fields)
         VALUES (?, ?, ?, ?, 'change', ?)`,
		[userId, resource, objectId, objectRepr, JSON.stringify(changedFields)],
	);
}

export function logDelete(
	userId: number,
	resource: string,
	objectId: string,
	objectRepr: string,
): void {
	getDb().run(
		`INSERT INTO admin_log (user_id, resource, object_id, object_repr, action)
         VALUES (?, ?, ?, ?, 'delete')`,
		[userId, resource, objectId, objectRepr],
	);
}
