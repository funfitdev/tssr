import AdminLayout from "#/admin/components/admin-layout";
import { Field } from "#/admin/components/field";
import type { AdminSession } from "#/admin/middleware";
import { getModelAdmin } from "#/admin/registry";
import type { ActionProps } from "#/routes/router";

// GET /admin/:resource/new
export async function newForm(
	{ params, request }: ActionProps<"/admin/:resource/new", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const url = new URL(request.url);
	const errorMsg = url.searchParams.get("error");

	const fields = await admin.getFields();

	return (
		<AdminLayout
			title={`Add ${admin.label}`}
			currentResource={params.resource}
			username={session.user.username}
		>
			<div className="mb-4">
				<a
					href={`/admin/${params.resource}`}
					className="text-sm text-gray-500 hover:underline"
				>
					← {admin.labelPlural}
				</a>
			</div>

			<h2 className="text-lg font-semibold mb-6">Add {admin.label}</h2>

			{errorMsg && (
				<div className="bg-red-50 border border-red-200 text-red-700 rounded px-4 py-3 mb-4 text-sm">
					Please fix the errors below and try again.
				</div>
			)}

			<form
				method="POST"
				action={`/admin/${params.resource}`}
				className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-5 max-w-2xl"
			>
				{fields.map((f) => (
					<Field key={f.name} field={f} />
				))}
				<div className="flex gap-3 pt-2 border-t border-gray-100">
					<button
						type="submit"
						className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 transition-colors"
					>
						Save
					</button>
					<a
						href={`/admin/${params.resource}`}
						className="text-sm text-gray-500 self-center hover:underline"
					>
						Cancel
					</a>
				</div>
			</form>
		</AdminLayout>
	);
}

// GET /admin/:resource/:id/edit
export async function editForm(
	{ params, request }: ActionProps<"/admin/:resource/:id/edit", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const row = await admin.get(params.id);
	if (!row) return new Response("Not Found", { status: 404 });

	const url = new URL(request.url);
	const errorMsg = url.searchParams.get("error");

	const fields = await admin.getFields(params.id);

	return (
		<AdminLayout
			title={`Edit ${admin.label}`}
			currentResource={params.resource}
			username={session.user.username}
		>
			<div className="mb-4 flex items-center gap-3">
				<a
					href={`/admin/${params.resource}`}
					className="text-sm text-gray-500 hover:underline"
				>
					← {admin.labelPlural}
				</a>
				<a
					href={`/admin/${params.resource}/${params.id}/history`}
					className="text-sm text-gray-400 hover:underline"
				>
					History
				</a>
			</div>

			<h2 className="text-lg font-semibold mb-1">Edit {admin.label}</h2>
			<p className="text-gray-400 mb-6">{admin.repr(row)}</p>

			{errorMsg && (
				<div className="bg-red-50 border border-red-200 text-red-700 rounded px-4 py-3 mb-4 text-sm">
					Please fix the errors below and try again.
				</div>
			)}

			<form
				method="POST"
				action={`/admin/${params.resource}/${params.id}`}
				className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-5 max-w-2xl"
			>
				<input type="hidden" name="_method" value="PUT" />
				{fields.map((f) => (
					<Field key={f.name} field={f} value={row[f.name]} />
				))}
				<div className="flex gap-3 pt-2 border-t border-gray-100">
					<button
						type="submit"
						className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 transition-colors"
					>
						Save Changes
					</button>
					<a
						href={`/admin/${params.resource}/${params.id}/delete`}
						className="text-sm text-red-500 self-center hover:underline ml-auto"
					>
						Delete
					</a>
				</div>
			</form>
		</AdminLayout>
	);
}
