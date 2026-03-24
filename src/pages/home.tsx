import Layout from "#/components/layout";
import type { PageProps } from "#/routes";

type Props = PageProps<"/", undefined>;

export default async function HomePage({ request }: Props) {
	const { pathname } = new URL(request.url);

	return (
		<Layout title="Home">
			<main className="max-w-2xl mx-auto p-8">
				<h1 className="text-3xl font-bold mb-4">Welcome</h1>
				<p className="text-gray-600 mb-6">
					You are visiting <code>{pathname}</code>
				</p>
				<nav className="flex gap-4">
					<a href="/products" className="text-blue-600 hover:underline">
						Products
					</a>
					<a href="/products/42" className="text-blue-600 hover:underline">
						Product #42
					</a>
				</nav>
			</main>
		</Layout>
	);
}
