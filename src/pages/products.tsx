import { z } from "zod";
import Layout from "#/components/layout";
import type { PageProps } from "#/routes";

// Export the schema so routes/index.tsx can reference it
export const productsSearch = z.object({
	page: z.coerce.number().min(1).default(1),
	q: z.string().optional(),
});

type Props = PageProps<"/products", typeof productsSearch>;

// Simulated async data fetch — swap for a real DB call
async function fetchProducts(page: number, query?: string) {
	await Bun.sleep(0);
	const all = Array.from({ length: 30 }, (_, i) => ({
		id: i + 1,
		name: `Product ${i + 1}`,
	}));
	const filtered = query
		? all.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
		: all;
	const perPage = 10;
	return {
		items: filtered.slice((page - 1) * perPage, page * perPage),
		total: filtered.length,
		page,
		perPage,
	};
}

export default async function ProductsPage({ search }: Props) {
	const { page, q } = search;
	const { items, total, perPage } = await fetchProducts(page, q);
	const totalPages = Math.ceil(total / perPage);

	return (
		<Layout title="Products">
			<main className="max-w-2xl mx-auto p-8">
				<h1 className="text-3xl font-bold mb-6">Products</h1>

				<form method="get" className="mb-6 flex gap-2">
					<input
						name="q"
						defaultValue={q ?? ""}
						placeholder="Search…"
						className="border rounded px-3 py-1.5 flex-1"
					/>
					<button
						type="submit"
						className="bg-blue-600 text-white px-4 py-1.5 rounded"
					>
						Search
					</button>
				</form>

				<ul className="divide-y border rounded mb-6">
					{items.map((p) => (
						<li key={p.id} className="px-4 py-3">
							<a
								href={`/products/${p.id}`}
								className="text-blue-600 hover:underline"
							>
								{p.name}
							</a>
						</li>
					))}
					{items.length === 0 && (
						<li className="px-4 py-3 text-gray-500">No products found.</li>
					)}
				</ul>

				<div className="flex gap-4 items-center">
					{page > 1 && (
						<a
							href={`/products?page=${page - 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
							className="text-blue-600 hover:underline"
						>
							← Prev
						</a>
					)}
					<span className="text-gray-500">
						Page {page} of {totalPages}
					</span>
					{page < totalPages && (
						<a
							href={`/products?page=${page + 1}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
							className="text-blue-600 hover:underline"
						>
							Next →
						</a>
					)}
				</div>

				<div className="mt-6">
					<a href="/" className="text-gray-500 hover:underline text-sm">
						← Back home
					</a>
				</div>
			</main>
		</Layout>
	);
}
