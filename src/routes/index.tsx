import HomePage from "#/pages/home";
import ProductDetailPage from "#/pages/product-detail";
import ProductsPage, { productsSearch } from "#/pages/products";
import { createRouter, route } from "#/routes/router";

export type { PageProps } from "#/routes/router";

// ─── Route table ─────────────────────────────────────────────────────────────
//
// Declare every URL your app handles. Execution order matters: the first match
// wins, just like Phoenix Router. Add `search` to get Zod-validated, typed
// query params inside the component.
//
// Link usage — import { Link } from '#/routes' anywhere that does NOT get
// transitively imported by pages themselves (e.g. nav bars, breadcrumbs,
// email templates). The type will only accept `to` values listed here, and
// will require `params` when the path contains a segment like :id.

const routes = [
	route("/", HomePage),

	route("/products", ProductsPage, {
		// ?page=2&q=widget — page coerced from string, defaults to 1
		search: productsSearch,
	}),

	route("/products/:id", ProductDetailPage),
] as const;

export const router = createRouter(routes);

/**
 * Type-safe Link — only accepts paths declared above.
 *
 * @example
 * <Link to="/">Home</Link>
 * <Link to="/products" search={{ page: 2, q: 'widget' }}>Search</Link>
 * <Link to="/products/:id" params={{ id: String(product.id) }}>View</Link>
 */
export const { Link } = router;

/** Drop this into Bun.serve routes as `"/*": router.handle` */
export const { handle } = router;
