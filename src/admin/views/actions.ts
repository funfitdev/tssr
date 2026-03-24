import { logAdd, logChange, logDelete } from "#/admin/log";
import type { AdminSession } from "#/admin/middleware";
import { getModelAdmin } from "#/admin/registry";
import type { ActionProps } from "#/routes/router";

// POST /admin/:resource
export async function createAction(
	{ params, request }: ActionProps<"/admin/:resource", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const data = await request.formData();
	const { id, errors } = await admin.create(data);

	if (errors) {
		return Response.redirect(`/admin/${params.resource}/new?error=1`, 302);
	}

	const row = await admin.get(id);
	if (row) logAdd(session.user.id, params.resource, id, admin.repr(row));

	return Response.redirect(`/admin/${params.resource}`, 303);
}

// PUT /admin/:resource/:id  (via _method override)
export async function updateAction(
	{ params, request }: ActionProps<"/admin/:resource/:id", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const before = await admin.get(params.id);
	if (!before) return new Response("Not Found", { status: 404 });

	const data = await request.formData();
	const { errors } = await admin.update(params.id, data);

	if (errors) {
		return Response.redirect(
			`/admin/${params.resource}/${params.id}/edit?error=1`,
			302,
		);
	}

	const after = await admin.get(params.id);
	if (after) {
		const changed = [...data.keys()].filter(
			(k) => String(before[k] ?? "") !== String(after[k] ?? ""),
		);
		logChange(
			session.user.id,
			params.resource,
			params.id,
			admin.repr(after),
			changed,
		);
	}

	return Response.redirect(`/admin/${params.resource}`, 303);
}

// DELETE /admin/:resource/:id  (via _method override)
export async function deleteAction(
	{ params }: ActionProps<"/admin/:resource/:id", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const row = await admin.get(params.id);
	if (!row) return new Response("Not Found", { status: 404 });

	const repr = admin.repr(row);
	await admin.delete(params.id);
	logDelete(session.user.id, params.resource, params.id, repr);

	return Response.redirect(`/admin/${params.resource}`, 303);
}
