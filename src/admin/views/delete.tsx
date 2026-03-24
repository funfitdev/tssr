import AdminLayout from "#/admin/components/admin-layout";
import type { AdminSession } from "#/admin/middleware";
import { getModelAdmin } from "#/admin/registry";
import type { ActionProps } from "#/routes/router";

export async function deleteConfirm(
	{ params }: ActionProps<"/admin/:resource/:id/delete", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const row = await admin.get(params.id);
	if (!row) return new Response("Not Found", { status: 404 });

	return (
		<AdminLayout
			title={`Delete ${admin.label}`}
			currentResource={params.resource}
			username={session.user.username}
		>
			<div className="mb-4">
				<a
					href={`/admin/${params.resource}/${params.id}/edit`}
					className="text-sm text-gray-500 hover:underline"
				>
					← Back to {admin.repr(row)}
				</a>
			</div>

			<div className="max-w-lg bg-white rounded-lg shadow-sm border border-red-200 p-6">
				<h2 className="text-lg font-semibold text-red-700 mb-2">
					Confirm Deletion
				</h2>
				<p className="text-gray-700 mb-6">
					Are you sure you want to delete{" "}
					<strong>
						{admin.label}: {admin.repr(row)}
					</strong>
					? This action cannot be undone.
				</p>
				<div className="flex gap-4">
					<form method="POST" action={`/admin/${params.resource}/${params.id}`}>
						<input type="hidden" name="_method" value="DELETE" />
						<button
							type="submit"
							className="bg-red-600 text-white px-6 py-2 rounded hover:bg-red-700 transition-colors"
						>
							Yes, Delete
						</button>
					</form>
					<a
						href={`/admin/${params.resource}/${params.id}/edit`}
						className="text-sm text-gray-500 self-center hover:underline"
					>
						Cancel
					</a>
				</div>
			</div>
		</AdminLayout>
	);
}
