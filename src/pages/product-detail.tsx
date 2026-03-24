import Layout from "#/components/layout";
import type { PageProps } from "#/routes";

type Props = PageProps<"/products/:id", undefined>;

async function fetchProduct(id: string) {
	await Bun.sleep(0); // swap for a real DB call
	const n = Number(id);
	if (!Number.isInteger(n) || n < 1) return null;
	return {
		id: n,
		name: `Product ${n}`,
		description: `Description for product ${n}.`,
	};
}

export default async function ProductDetailPage({ params }: Props) {
	const product = await fetchProduct(params.id);

	if (!product) {
		return (
			<Layout title="Not Found">
				<main className="max-w-2xl mx-auto p-8">
					<h1 className="text-2xl font-bold mb-4">Product not found</h1>
					<a href="/products" className="text-blue-600 hover:underline">
						← Back to products
					</a>
				</main>
			</Layout>
		);
	}

	return (
		<Layout title={product.name}>
			<main className="max-w-2xl mx-auto p-8">
				<h1 className="text-3xl font-bold mb-2">{product.name}</h1>
				<p className="text-gray-600 mb-6">{product.description}</p>
				<a href="/products" className="text-blue-600 hover:underline">
					← Back to products
				</a>
			</main>
		</Layout>
	);
}
