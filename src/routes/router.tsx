import type React from "react";
import type { JSX } from "react";
import { renderToReadableStream } from "react-dom/server";

// ─── Schema constraint ────────────────────────────────────────────────────────
//
// Structural type matching Zod v4 schemas (and any lib using _zod phantom types).

export type AnySchema = {
	readonly _zod: {
		readonly output: unknown;
		readonly input: unknown;
	};
	safeParse(data: unknown): { success: boolean; data?: unknown };
};

type SchemaOutput<S extends AnySchema | undefined> = S extends AnySchema
	? S["_zod"]["output"]
	: Record<string, never>;

// ─── Param extraction ─────────────────────────────────────────────────────────

type ExtractParamNames<T extends string> =
	T extends `${string}:${infer P}/${infer Rest}`
		? P | ExtractParamNames<`/${Rest}`>
		: T extends `${string}:${infer P}`
			? P
			: never;

type PathParams<T extends string> = [ExtractParamNames<T>] extends [never]
	? Record<string, never>
	: Record<ExtractParamNames<T>, string>;

// ─── Method + ActionResult ────────────────────────────────────────────────────

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * A handler may return rendered JSX **or** a raw Response (e.g. redirect).
 *
 * @example
 * // Render HTML
 * return <Layout>…</Layout>
 *
 * // Redirect after form submission (PRG pattern)
 * return Response.redirect("/products", 303)
 *
 * // Custom response
 * return new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } })
 */
export type ActionResult = JSX.Element | Response;

// ─── Route definition ─────────────────────────────────────────────────────────

export type ActionProps<
	TPath extends string,
	TSearch extends AnySchema | undefined,
> = {
	params: PathParams<TPath>;
	/** Parsed + validated query params. Always empty for non-GET routes. */
	search: SchemaOutput<TSearch>;
	request: Request;
};

/** Alias kept for backwards-compat with GET-only page components. */
export type PageProps<
	TPath extends string,
	TSearch extends AnySchema | undefined,
> = ActionProps<TPath, TSearch>;

export type RouteConfig<
	TPath extends string = string,
	TSearch extends AnySchema | undefined = undefined,
> = {
	readonly method: Method;
	readonly path: TPath;
	readonly handler: (
		props: ActionProps<TPath, TSearch>,
	) => Promise<ActionResult> | ActionResult;
	readonly search?: TSearch;
};

// ─── Route helpers ────────────────────────────────────────────────────────────

/**
 * Declare a GET route. Attach a Zod schema via `options.search` for typed,
 * validated query params.
 *
 * @example
 * get("/posts", PostsPage, { search: z.object({ page: z.coerce.number().default(1) }) })
 */
export function get<
	TPath extends string,
	TSearch extends AnySchema | undefined = undefined,
>(
	path: TPath,
	handler: RouteConfig<TPath, TSearch>["handler"],
	options?: { search?: TSearch },
): RouteConfig<TPath, TSearch> {
	return {
		method: "GET",
		path,
		handler,
		search: options?.search,
	} as RouteConfig<TPath, TSearch>;
}

/** Declare a POST route (form submissions, creates). */
export function post<TPath extends string>(
	path: TPath,
	handler: RouteConfig<TPath, undefined>["handler"],
): RouteConfig<TPath, undefined> {
	return { method: "POST", path, handler };
}

/** Declare a PUT route (full resource replacement). */
export function put<TPath extends string>(
	path: TPath,
	handler: RouteConfig<TPath, undefined>["handler"],
): RouteConfig<TPath, undefined> {
	return { method: "PUT", path, handler };
}

/** Declare a PATCH route (partial update). */
export function patch<TPath extends string>(
	path: TPath,
	handler: RouteConfig<TPath, undefined>["handler"],
): RouteConfig<TPath, undefined> {
	return { method: "PATCH", path, handler };
}

/** Declare a DELETE route. (`delete` is a reserved word so this is `del`.) */
export function del<TPath extends string>(
	path: TPath,
	handler: RouteConfig<TPath, undefined>["handler"],
): RouteConfig<TPath, undefined> {
	return { method: "DELETE", path, handler };
}

// ─── Resources ────────────────────────────────────────────────────────────────
//
// Mirrors Phoenix's `resources` macro. Spread the result into your route list:
//
//   const routes = [
//     get("/", HomePage),
//     ...resources("/products", ProductController),
//   ] as const
//
// Generated routes (only actions present on the controller are registered):
//
//   GET    /base          → index   list all
//   GET    /base/new      → new     render create form   ← before /:id !
//   POST   /base          → create  handle form submit
//   GET    /base/:id      → show    render one record
//   GET    /base/:id/edit → edit    render edit form
//   PUT    /base/:id      → update  handle full replace
//   PATCH  /base/:id      → update  handle partial update (same handler)
//   DELETE /base/:id      → delete  handle deletion
//
// Note: typed Link paths come only from explicit get() calls; resources()
// routes use `string` paths internally. Use explicit get() if you need
// compile-time path checking in <Link>.

type AnyHandler = (props: {
	params: Record<string, string>;
	search: unknown;
	request: Request;
}) => Promise<ActionResult> | ActionResult;

export type ResourceController<TBase extends string> = {
	/** GET  /base          — list view */
	index?: RouteConfig<TBase, AnySchema | undefined>["handler"];
	/** GET  /base/new      — new-record form */
	new?: RouteConfig<TBase, undefined>["handler"];
	/** POST /base          — create action */
	create?: RouteConfig<TBase, undefined>["handler"];
	/** GET  /base/:id      — detail view */
	show?: RouteConfig<`${TBase}/:id`, undefined>["handler"];
	/** GET  /base/:id/edit — edit form */
	edit?: RouteConfig<`${TBase}/:id`, undefined>["handler"];
	/** PUT + PATCH /base/:id — update action */
	update?: RouteConfig<`${TBase}/:id`, undefined>["handler"];
	/** DELETE /base/:id    — delete action */
	delete?: RouteConfig<`${TBase}/:id`, undefined>["handler"];
};

export function resources<TBase extends string>(
	base: TBase,
	controller: ResourceController<TBase>,
): AnyRouteConfig[] {
	const cast = (h: unknown) => h as AnyHandler;
	const r: AnyRouteConfig[] = [];
	// /new MUST be registered before /:id so the literal segment wins
	if (controller.index)
		r.push({ method: "GET", path: base, handler: cast(controller.index) });
	if (controller.new)
		r.push({
			method: "GET",
			path: `${base}/new`,
			handler: cast(controller.new),
		});
	if (controller.create)
		r.push({ method: "POST", path: base, handler: cast(controller.create) });
	if (controller.show)
		r.push({
			method: "GET",
			path: `${base}/:id`,
			handler: cast(controller.show),
		});
	if (controller.edit)
		r.push({
			method: "GET",
			path: `${base}/:id/edit`,
			handler: cast(controller.edit),
		});
	if (controller.update) {
		r.push({
			method: "PUT",
			path: `${base}/:id`,
			handler: cast(controller.update),
		});
		r.push({
			method: "PATCH",
			path: `${base}/:id`,
			handler: cast(controller.update),
		});
	}
	if (controller.delete)
		r.push({
			method: "DELETE",
			path: `${base}/:id`,
			handler: cast(controller.delete),
		});
	return r;
}

// ─── Path matching ────────────────────────────────────────────────────────────

function matchPath(
	pattern: string,
	pathname: string,
): Record<string, string> | null {
	const pp = pattern.split("/");
	const up = pathname.split("/");
	if (pp.length !== up.length) return null;
	const params: Record<string, string> = {};
	for (const [i, seg] of pp.entries()) {
		if (seg.startsWith(":")) {
			params[seg.slice(1)] = decodeURIComponent(up[i] ?? "");
		} else if (seg !== up[i]) {
			return null;
		}
	}
	return params;
}

// ─── href building ────────────────────────────────────────────────────────────

export function buildHref(
	path: string,
	params?: Record<string, string>,
	search?: Record<string, unknown>,
): string {
	let href = path;
	if (params) {
		for (const [key, value] of Object.entries(params)) {
			href = href.replace(`:${key}`, encodeURIComponent(value));
		}
	}
	if (search) {
		const qs = new URLSearchParams();
		for (const [key, val] of Object.entries(search)) {
			if (val !== undefined && val !== null) qs.set(key, String(val));
		}
		const s = qs.toString();
		if (s) href += `?${s}`;
	}
	return href;
}

// ─── DOCTYPE streaming ────────────────────────────────────────────────────────

function withDoctype(
	stream: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
	const enc = new TextEncoder();
	const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
	const writer = writable.getWriter();
	void (async () => {
		await writer.write(enc.encode("<!DOCTYPE html>"));
		const reader = stream.getReader();
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				await writer.write(value);
			}
		} finally {
			await writer.close();
		}
	})();
	return readable;
}

// ─── Link types ───────────────────────────────────────────────────────────────

type AnyRouteConfig = RouteConfig<string, AnySchema | undefined>;

type RouteLinkProps<R extends AnyRouteConfig> =
	R extends RouteConfig<infer P, infer S>
		? { to: P } & ([ExtractParamNames<P>] extends [never]
				? { params?: never }
				: { params: Record<ExtractParamNames<P>, string> }) &
				(S extends AnySchema
					? { search?: Partial<SchemaOutput<S>> }
					: { search?: never })
		: never;

/**
 * Props for the typed Link component. Only GET routes are valid `to` targets —
 * non-GET routes are forms, not anchors.
 */
export type LinkProps<T extends readonly AnyRouteConfig[]> = Omit<
	React.AnchorHTMLAttributes<HTMLAnchorElement>,
	"href"
> & { children?: React.ReactNode } & RouteLinkProps<
		Extract<T[number], { method: "GET" }>
	>;

// ─── Router ───────────────────────────────────────────────────────────────────

export type Router<T extends readonly AnyRouteConfig[]> = {
	/** Drop-in Bun request handler — use as `"/*": router.handle` */
	handle: (req: Request) => Promise<Response>;
	/** Type-safe anchor — only accepts paths with a registered GET route */
	Link: (props: LinkProps<T>) => JSX.Element;
};

export function createRouter<const T extends readonly AnyRouteConfig[]>(
	routes: T,
): Router<T> {
	type InternalRoute = {
		method: Method;
		path: string;
		handler: AnyHandler;
		search?: AnySchema;
	};
	const internal = routes as unknown as readonly InternalRoute[];

	async function handle(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const pathname = url.pathname.replace(/\/$/, "") || "/";
		const method = req.method.toUpperCase() as Method;

		let pathMatched = false;

		for (const r of internal) {
			const params = matchPath(r.path, pathname);
			if (params === null) continue;
			pathMatched = true;

			if (r.method !== method) continue;

			let search: Record<string, unknown> = {};
			if (r.search && method === "GET") {
				const raw = Object.fromEntries(url.searchParams.entries());
				const result = r.search.safeParse(raw);
				if (!result.success) {
					const defaults = r.search.safeParse({});
					if (defaults.success) {
						const fallback = buildHref(
							pathname,
							undefined,
							defaults.data as Record<string, unknown>,
						);
						return Response.redirect(new URL(fallback, url).toString(), 302);
					}
					return new Response("Invalid query parameters", { status: 400 });
				}
				search = result.data as Record<string, unknown>;
			}

			try {
				const result = await r.handler({ params, search, request: req });
				// Handler returned a plain Response (redirect, JSON, etc.) — pass through
				if (result instanceof Response) return result;
				// Handler returned JSX — render to streaming HTML
				const stream = await renderToReadableStream(result, {
					onError: (err) => console.error("[render]", err),
				});
				return new Response(withDoctype(stream), {
					headers: { "Content-Type": "text/html; charset=utf-8" },
				});
			} catch (err) {
				console.error("[handler]", err);
				return new Response("Internal Server Error", { status: 500 });
			}
		}

		return new Response(pathMatched ? "Method Not Allowed" : "Not Found", {
			status: pathMatched ? 405 : 404,
		});
	}

	function Link(props: LinkProps<T>) {
		const { to, params, search, children, ...rest } = props as {
			to: string;
			params?: Record<string, string>;
			search?: Record<string, unknown>;
			children?: React.ReactNode;
			[key: string]: unknown;
		};
		return (
			<a
				href={buildHref(to, params, search)}
				{...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
			>
				{children}
			</a>
		);
	}

	return { handle, Link };
}

// Convenience re-exports
export type { SchemaOutput };
