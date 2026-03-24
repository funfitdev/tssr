import type React from "react";
import type { JSX } from "react";
import { renderToReadableStream } from "react-dom/server";

// ─── Schema constraint ────────────────────────────────────────────────────────
//
// Structural type that matches Zod (v4) schemas — and any other library whose
// schemas carry `_zod.output` / `_zod.input` phantom types and `safeParse`.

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

type SchemaInput<S extends AnySchema | undefined> = S extends AnySchema
	? S["_zod"]["input"]
	: never;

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

// ─── Route definition ─────────────────────────────────────────────────────────

export type PageProps<
	TPath extends string,
	TSearch extends AnySchema | undefined,
> = {
	params: PathParams<TPath>;
	search: SchemaOutput<TSearch>;
	request: Request;
};

export type RouteConfig<
	TPath extends string = string,
	TSearch extends AnySchema | undefined = undefined,
> = {
	readonly path: TPath;
	readonly component: (
		props: PageProps<TPath, TSearch>,
	) => Promise<JSX.Element> | JSX.Element;
	readonly search?: TSearch;
};

/**
 * Declare a single route. Pass a Zod object schema as `options.search` to get
 * automatic query-param validation and typed `search` in the component.
 *
 * @example
 * route('/posts/:id', PostPage)
 * route('/search', SearchPage, { search: z.object({ q: z.string().optional() }) })
 */
export function route<
	TPath extends string,
	TSearch extends AnySchema | undefined = undefined,
>(
	path: TPath,
	component: RouteConfig<TPath, TSearch>["component"],
	options?: { search?: TSearch },
): RouteConfig<TPath, TSearch> {
	return { path, component, search: options?.search } as RouteConfig<
		TPath,
		TSearch
	>;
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
	for (let i = 0; i < pp.length; i++) {
		if (pp[i]!.startsWith(":")) {
			params[pp[i]!.slice(1)] = decodeURIComponent(up[i] ?? "");
		} else if (pp[i] !== up[i]) {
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
		if (s) href += "?" + s;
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

// Convenience alias used throughout as the upper bound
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

export type LinkProps<T extends readonly AnyRouteConfig[]> = Omit<
	React.AnchorHTMLAttributes<HTMLAnchorElement>,
	"href"
> & { children?: React.ReactNode } & RouteLinkProps<T[number]>;

// ─── Router ───────────────────────────────────────────────────────────────────

export type Router<T extends readonly AnyRouteConfig[]> = {
	/** Drop-in Bun request handler — use as `"/*": handle` in Bun.serve routes */
	handle: (req: Request) => Promise<Response>;
	/** Type-safe anchor: only accepts paths declared in your route list */
	Link: (props: LinkProps<T>) => JSX.Element;
};

export function createRouter<const T extends readonly AnyRouteConfig[]>(
	routes: T,
): Router<T> {
	// Widen the route array to a simple internal type so we can call safeParse
	// without fighting Zod's variance annotations. Type safety is enforced at
	// the route() call-site; inside the router we only need structural access.
	type InternalRoute = {
		path: string;
		component: (props: {
			params: Record<string, string>;
			search: Record<string, unknown>;
			request: Request;
		}) => Promise<JSX.Element> | JSX.Element;
		search?: AnySchema;
	};
	const internal = routes as unknown as readonly InternalRoute[];

	async function handle(req: Request): Promise<Response> {
		const url = new URL(req.url);
		// Normalise trailing slash so "/about/" matches "/about"
		const pathname = url.pathname.replace(/\/$/, "") || "/";

		for (const r of internal) {
			const params = matchPath(r.path, pathname);
			if (params === null) continue;

			let search: Record<string, unknown> = {};
			if (r.search) {
				const raw = Object.fromEntries(url.searchParams.entries());
				const result = r.search.safeParse(raw);
				if (!result.success) {
					// Redirect to the same path with schema defaults applied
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
				const element = await r.component({ params, search, request: req });
				const stream = await renderToReadableStream(element, {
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

		return new Response("Not Found", { status: 404 });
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

// Convenience re-export for callers that need to type search schemas
export type { SchemaOutput, SchemaInput };
