import AdminLayout from "#/admin/components/admin-layout";
import type { AdminSession } from "#/admin/middleware";
import { getAllResources } from "#/admin/registry";
import { getDb } from "#/db/client";
import type { AdminLogRow } from "#/db/types";
import type { ActionProps } from "#/routes/router";

export async function dashboardPage(
	_props: ActionProps<"/admin", undefined>,
	session: AdminSession,
) {
	const db = getDb();
	const recentLog = db
		.query<AdminLogRow & { username: string }, []>(
			`SELECT l.*, u.username
             FROM admin_log l
             JOIN admin_users u ON u.id = l.user_id
             ORDER BY l.created_at DESC LIMIT 15`,
		)
		.all();

	const resources = getAllResources();

	return (
		<AdminLayout title="Dashboard" username={session.user.username}>
			<p className="text-gray-500 mb-6">
				Welcome back,{" "}
				<span className="font-medium text-gray-800">
					{session.user.username}
				</span>
				.
			</p>

			<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 mb-10">
				{resources.map(({ resource, admin }) => (
					<a
						key={resource}
						href={`/admin/${resource}`}
						className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 hover:shadow-md hover:border-blue-300 transition-all"
					>
						<p className="font-semibold text-gray-800">{admin.labelPlural}</p>
						<p className="text-xs text-gray-400 mt-1">
							Manage {admin.label.toLowerCase()}s
						</p>
					</a>
				))}
			</div>

			<h2 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-3">
				Recent Actions
			</h2>
			<div className="bg-white rounded-lg shadow-sm border border-gray-200 divide-y">
				{recentLog.map((entry) => (
					<div key={entry.id} className="px-4 py-3 flex items-center gap-3">
						<ActionBadge action={entry.action} />
						<span className="flex-1 text-gray-700 truncate">
							<a
								href={`/admin/${entry.resource}/${entry.object_id}/history`}
								className="hover:underline hover:text-blue-600"
							>
								{entry.object_repr}
							</a>{" "}
							<span className="text-gray-400">in {entry.resource}</span>
						</span>
						<span className="text-gray-400 shrink-0 text-xs">
							{entry.username}
						</span>
						<span className="text-gray-300 shrink-0 text-xs">
							{entry.created_at.slice(0, 16)}
						</span>
					</div>
				))}
				{recentLog.length === 0 && (
					<p className="px-4 py-6 text-gray-400 text-center">
						No actions recorded yet.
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
			className={`text-xs px-2 py-0.5 rounded font-medium shrink-0 ${styles[action] ?? "bg-gray-100 text-gray-600"}`}
		>
			{action}
		</span>
	);
}
