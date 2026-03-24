export interface AdminUserRow {
	id: number;
	username: string;
	email: string;
	password: string;
	is_active: number;
	is_superuser: number;
	first_name: string;
	last_name: string;
	created_at: string;
	last_login: string | null;
	[key: string]: unknown;
}

export interface AdminGroupRow {
	id: number;
	name: string;
	[key: string]: unknown;
}

export interface AdminPermissionRow {
	id: number;
	resource: string;
	action: "view" | "add" | "change" | "delete";
}

export interface AdminSessionRow {
	id: string;
	user_id: number;
	expires_at: string;
	created_at: string;
}

export interface AdminLogRow {
	id: number;
	created_at: string;
	user_id: number;
	resource: string;
	object_id: string;
	object_repr: string;
	action: "add" | "change" | "delete";
	changed_fields: string | null;
}
