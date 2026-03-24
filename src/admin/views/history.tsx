import AdminLayout from "#/admin/components/admin-layout";
import type { AdminSession } from "#/admin/middleware";
import { getModelAdmin } from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminLogRow } from "#/db/types";
import type { ActionProps } from "#/routes/router";

export async function historyView(
	{ params }: ActionProps<"/admin/:resource/:id/history", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const db = getDb();
	const entries = db
		.query<AdminLogRow & { username: string }, [string, string]>(
			`SELECT l.*, u.username
             FROM admin_log l
             JOIN admin_users u ON u.id = l.user_id
             WHERE l.resource = ? AND l.object_id = ?
             ORDER BY l.created_at DESC`,
		)
		.all(params.resource, params.id);

	const row = await admin.get(params.id);

	return (
		<AdminLayout
			title="History"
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
				{row && (
					<a
						href={`/admin/${params.resource}/${params.id}/edit`}
						className="text-sm text-blue-600 hover:underline"
					>
						Edit {admin.repr(row)}
					</a>
				)}
			</div>

			<h2 className="text-lg font-semibold mb-1">Change History</h2>
			{row && <p className="text-gray-400 mb-4">{admin.repr(row)}</p>}

			<div className="bg-white rounded-lg shadow-sm border border-gray-200 divide-y">
				{entries.map((e) => (
					<div key={e.id} className="px-4 py-3 flex items-start gap-3">
						<ActionBadge action={e.action} />
						<div className="flex-1 min-w-0">
							{e.action === "change" && e.changed_fields && (
								<p className="text-gray-600 text-sm">
									Changed:{" "}
									<span className="font-medium">
										{(JSON.parse(e.changed_fields) as string[]).join(", ")}
									</span>
								</p>
							)}
							{e.action === "add" && (
								<p className="text-gray-600 text-sm">Record created</p>
							)}
							{e.action === "delete" && (
								<p className="text-gray-600 text-sm">Record deleted</p>
							)}
							<p className="text-gray-400 text-xs mt-0.5">
								{e.username} — {e.created_at.slice(0, 16)}
							</p>
						</div>
					</div>
				))}
				{entries.length === 0 && (
					<p className="px-4 py-6 text-gray-400 text-center">
						No history recorded yet.
					</p>
				)}
			</div>
		</AdminLayout>
	);
}

function ActionBadge({ action }: { action: string }) {
	const styles: Record<string, string> = {
		add: "bg-green-100 text-green-700",
		change: "bg-yellow-100 text-yellow-700",
		delete: "bg-red-100 text-red-700",
	};
	return (
		<span
			className={`text-xs px-2 py-0.5 rounded font-medium shrink-0 mt-0.5 ${styles[action] ?? "bg-gray-100 text-gray-600"}`}
		>
			{action}
		</span>
	);
}
