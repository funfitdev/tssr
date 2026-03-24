import { type AdminSession, requireAuth } from "#/admin/middleware";
import { hasPerm, type PermAction } from "#/admin/permissions";
import type { ActionProps, ActionResult } from "#/routes/router";

// Side-effect imports — registers models into the global registry
import "#/admin/models/users";
import "#/admin/models/groups";

export type AdminHandler<TPath extends string> = (
	props: ActionProps<TPath, undefined>,
	session: AdminSession,
) => Promise<ActionResult> | ActionResult;

/**
 * Wraps an admin handler with session loading + optional permission guard.
 *
 * @param fn            The actual handler
 * @param action        Required permission action (optional)
 * @param getResource   Derives the resource name from path params (required when action is set)
 */
export function adminHandler<TPath extends string>(
	fn: AdminHandler<TPath>,
	action?: PermAction,
	getResource?: (params: Record<string, string>) => string,
): (props: ActionProps<TPath, undefined>) => Promise<ActionResult> {
	return async (props) => {
		const auth = requireAuth(props.request);
		if (auth instanceof Response) return auth;

		if (action && getResource) {
			const resource = getResource(props.params as Record<string, string>);
			if (!hasPerm(auth.user, resource, action)) {
				return new Response("Forbidden", { status: 403 });
			}
		}

		return fn(props, auth);
	};
}
