import { z } from "zod";
import { ensurePermissions } from "#/admin/permissions";
import { type ModelAdmin, registerModel } from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminGroupRow } from "#/db/types";

const schema = z.object({
	name: z.string().min(1).max(150),
});

const groupsAdmin: ModelAdmin = {
	label: "Group",
	labelPlural: "Groups",

	listColumns: [
		{ key: "id", label: "ID", sortable: true },
		{ key: "name", label: "Name", sortable: true },
	],

	searchFields: ["name"],
	defaultOrdering: "name",
	perPage: 25,

	async list({ search, orderBy, page, perPage }) {
		const db = getDb();
		const conditions: string[] = [];
		const params: string[] = [];

		if (search) {
			conditions.push("name LIKE ?");
			params.push(`%${search}%`);
		}

		const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
		const safeOrder =
			orderBy === "name" || orderBy === "-name"
				? orderBy.startsWith("-")
					? "name DESC"
					: "name ASC"
				: "name ASC";
		const offset = (page - 1) * perPage;

		const rows = db
			.query<AdminGroupRow, (string | number)[]>(
				`SELECT id, name FROM admin_groups ${where} ORDER BY ${safeOrder} LIMIT ? OFFSET ?`,
			)
			.all(...params, perPage, offset);

		const countRow = db
			.query<{ n: number }, string[]>(
				`SELECT COUNT(*) AS n FROM admin_groups ${where}`,
			)
			.get(...params);

		return { rows: rows, total: countRow?.n ?? 0 };
	},

	async get(id) {
		const row = getDb()
			.query<AdminGroupRow, [string]>(
				"SELECT id, name FROM admin_groups WHERE id = ?",
			)
			.get(id);
		return row ?? null;
	},

	async getFields(_id) {
		return [
			{
				name: "name",
				label: "Group Name",
				type: "text" as const,
				required: true,
			},
		];
	},

	async create(data) {
		const raw = Object.fromEntries(data.entries());
		const parsed = schema.safeParse(raw);
		if (!parsed.success) {
			const errors: Record<string, string> = {};
			for (const issue of parsed.error.issues)
				errors[String(issue.path[0])] = issue.message;
			return { id: "", errors };
		}
		const result = getDb()
			.query<{ id: number }, [string]>(
				"INSERT INTO admin_groups (name) VALUES (?) RETURNING id",
			)
			.get(parsed.data.name);
		return { id: String(result?.id ?? "") };
	},

	async update(id, data) {
		const raw = Object.fromEntries(data.entries());
		const parsed = schema.safeParse(raw);
		if (!parsed.success) {
			const errors: Record<string, string> = {};
			for (const issue of parsed.error.issues)
				errors[String(issue.path[0])] = issue.message;
			return { errors };
		}
		getDb().run("UPDATE admin_groups SET name = ? WHERE id = ?", [
			parsed.data.name,
			id,
		]);
		return {};
	},

	async delete(id) {
		getDb().run("DELETE FROM admin_groups WHERE id = ?", [id]);
	},

	repr(row) {
		return String(row.name ?? row.id);
	},
};

registerModel("groups", groupsAdmin);
ensurePermissions("groups");
