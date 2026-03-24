import { z } from "zod";
import { ensurePermissions } from "#/admin/permissions";
import {
	type FieldDef,
	type ModelAdmin,
	registerModel,
} from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminUserRow } from "#/db/types";

const createSchema = z.object({
	username: z.string().min(1).max(150),
	email: z.email(),
	password: z.string().min(8),
	is_superuser: z.coerce.number().int().min(0).max(1).default(0),
	is_active: z.coerce.number().int().min(0).max(1).default(1),
	first_name: z.string().default(""),
	last_name: z.string().default(""),
});

const updateSchema = createSchema.omit({ password: true }).extend({
	password: z.union([z.string().min(8), z.literal("")]).optional(),
});

const usersAdmin: ModelAdmin = {
	label: "User",
	labelPlural: "Users",

	listColumns: [
		{ key: "id", label: "ID", sortable: true },
		{ key: "username", label: "Username", sortable: true },
		{ key: "email", label: "Email", sortable: true },
		{
			key: "is_superuser",
			label: "Superuser",
			render: (r) => (r.is_superuser ? "✓" : "—"),
		},
		{
			key: "is_active",
			label: "Active",
			render: (r) => (r.is_active ? "✓" : "—"),
		},
		{ key: "last_login", label: "Last Login", sortable: true },
	],

	listFilters: [
		{
			key: "is_active",
			label: "Active",
			choices: [
				{ value: "1", label: "Yes" },
				{ value: "0", label: "No" },
			],
		},
		{
			key: "is_superuser",
			label: "Superuser",
			choices: [
				{ value: "1", label: "Yes" },
				{ value: "0", label: "No" },
			],
		},
	],

	searchFields: ["username", "email", "first_name", "last_name"],
	defaultOrdering: "username",
	perPage: 25,

	async list({ search, filters, orderBy, page, perPage }) {
		const db = getDb();
		const conditions: string[] = [];
		const params: string[] = [];

		if (search) {
			conditions.push(
				"(username LIKE ? OR email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)",
			);
			const like = `%${search}%`;
			params.push(like, like, like, like);
		}
		if (filters) {
			for (const [key, val] of Object.entries(filters)) {
				conditions.push(`${key} = ?`);
				params.push(val);
			}
		}

		const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

		// Validate orderBy against known columns to prevent SQL injection
		const allowedOrder = new Set([
			"id",
			"-id",
			"username",
			"-username",
			"email",
			"-email",
			"last_login",
			"-last_login",
		]);
		const safeOrder =
			orderBy && allowedOrder.has(orderBy)
				? orderBy.startsWith("-")
					? `${orderBy.slice(1)} DESC`
					: `${orderBy} ASC`
				: "username ASC";

		const offset = (page - 1) * perPage;

		const rows = db
			.query<AdminUserRow, (string | number)[]>(
				`SELECT id, username, email, is_active, is_superuser, first_name, last_name, created_at, last_login
                 FROM admin_users ${where} ORDER BY ${safeOrder} LIMIT ? OFFSET ?`,
			)
			.all(...params, perPage, offset);

		const countRow = db
			.query<{ n: number }, string[]>(
				`SELECT COUNT(*) AS n FROM admin_users ${where}`,
			)
			.get(...params);

		return {
			rows: rows,
			total: countRow?.n ?? 0,
		};
	},

	async get(id) {
		const row = getDb()
			.query<AdminUserRow, [string]>(
				"SELECT id, username, email, is_active, is_superuser, first_name, last_name, created_at, last_login FROM admin_users WHERE id = ?",
			)
			.get(id);
		return row ?? null;
	},

	async getFields(id) {
		const fields: FieldDef[] = [
			{ name: "username", label: "Username", type: "text", required: true },
			{ name: "email", label: "Email", type: "email", required: true },
			{
				name: "password",
				label: id ? "New Password (leave blank to keep)" : "Password",
				type: "password",
				required: !id,
			},
			{ name: "first_name", label: "First Name", type: "text" },
			{ name: "last_name", label: "Last Name", type: "text" },
			{ name: "is_active", label: "Active", type: "boolean" },
			{ name: "is_superuser", label: "Superuser", type: "boolean" },
		];
		return fields;
	},

	async create(data) {
		const raw = Object.fromEntries(data.entries());
		// Checkboxes are absent when unchecked
		raw.is_active ??= "0";
		raw.is_superuser ??= "0";
		const parsed = createSchema.safeParse(raw);
		if (!parsed.success) {
			const errors: Record<string, string> = {};
			for (const issue of parsed.error.issues)
				errors[String(issue.path[0])] = issue.message;
			return { id: "", errors };
		}
		const d = parsed.data;
		const hash = await Bun.password.hash(d.password);
		const result = getDb()
			.query<{ id: number }, (string | number)[]>(
				`INSERT INTO admin_users (username, email, password, is_active, is_superuser, first_name, last_name)
                 VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			)
			.get(
				d.username,
				d.email,
				hash,
				d.is_active,
				d.is_superuser,
				d.first_name,
				d.last_name,
			);
		return { id: String(result?.id ?? "") };
	},

	async update(id, data) {
		const raw = Object.fromEntries(data.entries());
		raw.is_active ??= "0";
		raw.is_superuser ??= "0";
		const parsed = updateSchema.safeParse(raw);
		if (!parsed.success) {
			const errors: Record<string, string> = {};
			for (const issue of parsed.error.issues)
				errors[String(issue.path[0])] = issue.message;
			return { errors };
		}
		const d = parsed.data;
		const db = getDb();
		if (d.password) {
			const hash = await Bun.password.hash(d.password);
			db.run(
				`UPDATE admin_users
                 SET username=?, email=?, password=?, is_active=?, is_superuser=?, first_name=?, last_name=?
                 WHERE id=?`,
				[
					d.username,
					d.email,
					hash,
					d.is_active,
					d.is_superuser,
					d.first_name,
					d.last_name,
					id,
				],
			);
		} else {
			db.run(
				`UPDATE admin_users
                 SET username=?, email=?, is_active=?, is_superuser=?, first_name=?, last_name=?
                 WHERE id=?`,
				[
					d.username,
					d.email,
					d.is_active,
					d.is_superuser,
					d.first_name,
					d.last_name,
					id,
				],
			);
		}
		return {};
	},

	async delete(id) {
		getDb().run("DELETE FROM admin_users WHERE id = ?", [id]);
	},

	repr(row) {
		return String(row.username ?? row.id);
	},
};

registerModel("users", usersAdmin);
ensurePermissions("users");
