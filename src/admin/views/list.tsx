import AdminLayout from "#/admin/components/admin-layout";
import type { AdminSession } from "#/admin/middleware";
import { getModelAdmin } from "#/admin/registry";
import type { ActionProps } from "#/routes/router";

export async function listView(
	{ params, request }: ActionProps<"/admin/:resource", undefined>,
	session: AdminSession,
) {
	const admin = getModelAdmin(params.resource);
	if (!admin) return new Response("Not Found", { status: 404 });

	const url = new URL(request.url);
	const search = url.searchParams.get("q") ?? undefined;
	const orderBy = url.searchParams.get("order") ?? admin.defaultOrdering;
	const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
	const perPage = admin.perPage ?? 25;

	const filters: Record<string, string> = {};
	for (const filter of admin.listFilters ?? []) {
		const v = url.searchParams.get(filter.key);
		if (v) filters[filter.key] = v;
	}

	const { rows, total } = await admin.list({
		search,
		filters,
		orderBy,
		page,
		perPage,
	});
	const totalPages = Math.ceil(total / perPage);

	const buildUrl = (overrides: Record<string, string | number | undefined>) => {
		const p = new URLSearchParams(url.searchParams);
		for (const [k, v] of Object.entries(overrides)) {
			if (v == null) p.delete(k);
			else p.set(k, String(v));
		}
		return `/admin/${params.resource}?${p.toString()}`;
	};

	return (
		<AdminLayout
			title={admin.labelPlural}
			currentResource={params.resource}
			username={session.user.username}
		>
			<div className="flex items-center justify-between mb-4">
				<div>
					<h2 className="text-lg font-semibold">{admin.labelPlural}</h2>
					<p className="text-gray-400 text-xs mt-0.5">{total} total</p>
				</div>
				<a
					href={`/admin/${params.resource}/new`}
					className="bg-blue-600 text-white text-sm px-4 py-2 rounded hover:bg-blue-700 transition-colors"
				>
					+ Add {admin.label}
				</a>
			</div>

			{/* Search + filters */}
			<div className="flex flex-wrap gap-3 mb-4">
				<form method="GET" className="flex gap-2 flex-1 min-w-48">
					{/* Preserve active filters through search */}
					{Object.entries(filters).map(([k, v]) => (
						<input key={k} type="hidden" name={k} value={v} />
					))}
					<input
						name="q"
						defaultValue={search ?? ""}
						placeholder={`Search ${admin.labelPlural.toLowerCase()}…`}
						className="border border-gray-300 rounded px-3 py-1.5 text-sm flex-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
					<button
						type="submit"
						className="bg-gray-800 text-white text-sm px-4 py-1.5 rounded hover:bg-gray-700"
					>
						Search
					</button>
					{search && (
						<a
							href={`/admin/${params.resource}`}
							className="text-sm text-gray-500 self-center hover:underline"
						>
							Clear
						</a>
					)}
				</form>

				{(admin.listFilters ?? []).map((filter) => (
					<div key={filter.key} className="flex items-center gap-1">
						<span className="text-gray-500 text-xs">{filter.label}:</span>
						<a
							href={buildUrl({ [filter.key]: undefined, page: 1 })}
							className={`px-2 py-1 rounded text-xs ${
								!filters[filter.key]
									? "bg-blue-600 text-white"
									: "bg-gray-200 text-gray-700 hover:bg-gray-300"
							}`}
						>
							All
						</a>
						{filter.choices.map((c) => (
							<a
								key={c.value}
								href={buildUrl({
									[filter.key]: c.value,
									page: 1,
								})}
								className={`px-2 py-1 rounded text-xs ${
									filters[filter.key] === c.value
										? "bg-blue-600 text-white"
										: "bg-gray-200 text-gray-700 hover:bg-gray-300"
								}`}
							>
								{c.label}
							</a>
						))}
					</div>
				))}
			</div>

			{/* Table */}
			<div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden mb-4">
				<table className="w-full text-sm">
					<thead className="bg-gray-50 border-b border-gray-200">
						<tr>
							{admin.listColumns.map((col) => (
								<th
									key={col.key}
									className="px-4 py-3 text-left font-medium text-gray-600"
								>
									{col.sortable ? (
										<a
											href={buildUrl({
												order: orderBy === col.key ? `-${col.key}` : col.key,
											})}
											className="hover:text-blue-600 flex items-center gap-1"
										>
											{col.label}
											{orderBy === col.key && (
												<span className="text-blue-500">↑</span>
											)}
											{orderBy === `-${col.key}` && (
												<span className="text-blue-500">↓</span>
											)}
										</a>
									) : (
										col.label
									)}
								</th>
							))}
							<th className="px-4 py-3 w-24" />
						</tr>
					</thead>
					<tbody className="divide-y divide-gray-100">
						{rows.map((row) => (
							<tr
								key={String(row.id)}
								className="hover:bg-gray-50 transition-colors"
							>
								{admin.listColumns.map((col) => (
									<td key={col.key} className="px-4 py-3 text-gray-700">
										{col.render ? col.render(row) : String(row[col.key] ?? "—")}
									</td>
								))}
								<td className="px-4 py-3 text-right space-x-3 shrink-0">
									<a
										href={`/admin/${params.resource}/${row.id}/edit`}
										className="text-blue-600 hover:underline"
									>
										Edit
									</a>
									<a
										href={`/admin/${params.resource}/${row.id}/delete`}
										className="text-red-500 hover:underline"
									>
										Delete
									</a>
								</td>
							</tr>
						))}
						{rows.length === 0 && (
							<tr>
								<td
									colSpan={admin.listColumns.length + 1}
									className="px-4 py-10 text-center text-gray-400"
								>
									No {admin.labelPlural.toLowerCase()} found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{/* Pagination */}
			{totalPages > 1 && (
				<div className="flex items-center gap-3 text-sm">
					{page > 1 && (
						<a
							href={buildUrl({ page: page - 1 })}
							className="text-blue-600 hover:underline"
						>
							← Previous
						</a>
					)}
					<span className="text-gray-500">
						Page {page} of {totalPages}
					</span>
					{page < totalPages && (
						<a
							href={buildUrl({ page: page + 1 })}
							className="text-blue-600 hover:underline"
						>
							Next →
						</a>
					)}
				</div>
			)}
		</AdminLayout>
	);
}
