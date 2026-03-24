import { adminHandler } from "#/admin/index";
import {
	createAction,
	deleteAction,
	updateAction,
} from "#/admin/views/actions";
import { dashboardPage } from "#/admin/views/dashboard";
import { deleteConfirm } from "#/admin/views/delete";
import { editForm, newForm } from "#/admin/views/form";
import { historyView } from "#/admin/views/history";
import { listView } from "#/admin/views/list";
import { loginAction, loginPage, logoutAction } from "#/admin/views/login";
import HomePage from "#/pages/home";
import ProductDetailPage from "#/pages/product-detail";
import ProductsPage, { productsSearch } from "#/pages/products";
import {
	createRouter,
	del,
	get,
	patch,
	post,
	put,
	resources,
} from "#/routes/router";

export type { ActionProps, PageProps } from "#/routes/router";

// ─── Route table ─────────────────────────────────────────────────────────────
//
// Each entry is METHOD + path + handler, exactly like Phoenix Router.
// First match wins. Handlers return JSX.Element (renders HTML) or a Response
// (redirect, JSON, etc.).
//
// Shorthand with resources() — generates all CRUD routes at once:
//
//   ...resources("/products", {
//     index:  ProductsPage,          // GET  /products
//     show:   ProductDetailPage,     // GET  /products/:id
//     create: ProductsController.create,  // POST /products
//     update: ProductsController.update,  // PUT + PATCH /products/:id
//     delete: ProductsController.delete,  // DELETE /products/:id
//   })
//
// Explicit style (used below) — full control, typed Link paths:

const routes = [
	// ─── Admin ───────────────────────────────────────────────────────────────
	// Auth (no guard)
	get("/admin/login", loginPage),
	post("/admin/login", loginAction),
	post("/admin/logout", logoutAction),

	// Dashboard
	get("/admin", adminHandler(dashboardPage)),

	// Resource CRUD — :resource maps to registry key ("users", "groups", …)
	get(
		"/admin/:resource",
		adminHandler(listView, "view", (p) => p.resource),
	),
	get(
		"/admin/:resource/new",
		adminHandler(newForm, "add", (p) => p.resource),
	),
	post(
		"/admin/:resource",
		adminHandler(createAction, "add", (p) => p.resource),
	),
	get(
		"/admin/:resource/:id/edit",
		adminHandler(editForm, "change", (p) => p.resource),
	),
	put(
		"/admin/:resource/:id",
		adminHandler(updateAction, "change", (p) => p.resource),
	),
	get(
		"/admin/:resource/:id/delete",
		adminHandler(deleteConfirm, "delete", (p) => p.resource),
	),
	del(
		"/admin/:resource/:id",
		adminHandler(deleteAction, "delete", (p) => p.resource),
	),
	get(
		"/admin/:resource/:id/history",
		adminHandler(historyView, "view", (p) => p.resource),
	),

	// ─── App ─────────────────────────────────────────────────────────────────
	get("/", HomePage),

	// List — Zod search schema gives typed + validated query params
	get("/products", ProductsPage, { search: productsSearch }),

	// Mutations — handlers return Response.redirect() after processing
	post("/products", async ({ request: _req }) => {
		// TODO: await _req.formData() and insert into DB
		return Response.redirect("/products", 303);
	}),

	// Detail
	get("/products/:id", ProductDetailPage),

	// Update
	put("/products/:id", async ({ params, request: _req }) => {
		// TODO: await _req.formData() and update record params.id
		return Response.redirect(`/products/${params.id}`, 303);
	}),

	patch("/products/:id", async ({ params, request: _req }) => {
		// TODO: await _req.formData() and partially update params.id
		return Response.redirect(`/products/${params.id}`, 303);
	}),

	// Delete
	del("/products/:id", async ({ params: _params }) => {
		// TODO: delete record _params.id
		return Response.redirect("/products", 303);
	}),
] as const;

export const router = createRouter(routes);

/**
 * Type-safe Link — only accepts paths with a registered GET route.
 *
 * @example
 * <Link to="/">Home</Link>
 * <Link to="/products" search={{ page: 2, q: "widget" }}>Search</Link>
 * <Link to="/products/:id" params={{ id: String(product.id) }}>View</Link>
 */
export const { Link } = router;

export const { handle } = router;

// Suppress "unused import" — these are re-exported for consumers
export { del, get, patch, post, put, resources };
