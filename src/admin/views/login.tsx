import AdminLayout from "#/admin/components/admin-layout";
import {
	clearSessionCookie,
	createSession,
	destroySession,
	getSessionId,
	sessionCookie,
} from "#/admin/middleware";
import { getDb } from "#/db/client";
import type { ActionProps } from "#/routes/router";

// GET /admin/login
export async function loginPage({
	request,
}: ActionProps<"/admin/login", undefined>) {
	const next = new URL(request.url).searchParams.get("next") ?? "/admin";
	return <LoginForm next={next} />;
}

// POST /admin/login
export async function loginAction({
	request,
}: ActionProps<"/admin/login", undefined>) {
	const data = await request.formData();
	const username = String(data.get("username") ?? "");
	const password = String(data.get("password") ?? "");
	const next = String(data.get("next") ?? "/admin");

	const db = getDb();
	const user = db
		.query<{ id: number; password: string; is_active: number }, [string]>(
			"SELECT id, password, is_active FROM admin_users WHERE username = ?",
		)
		.get(username);

	const valid =
		user?.is_active && (await Bun.password.verify(password, user.password));

	if (!valid) {
		return (
			<LoginForm
				next={next}
				defaultUsername={username}
				error="Invalid username or password."
			/>
		);
	}

	const sid = createSession(user.id);
	db.run("UPDATE admin_users SET last_login = datetime('now') WHERE id = ?", [
		user.id,
	]);

	const redirectTo = next.startsWith("/") ? next : "/admin";
	return new Response(null, {
		status: 302,
		headers: {
			Location: redirectTo,
			"Set-Cookie": sessionCookie(sid),
		},
	});
}

// POST /admin/logout
export async function logoutAction({
	request,
}: ActionProps<"/admin/logout", undefined>) {
	const sid = getSessionId(request);
	if (sid) destroySession(sid);
	return new Response(null, {
		status: 302,
		headers: {
			Location: "/admin/login",
			"Set-Cookie": clearSessionCookie(),
		},
	});
}

// ─── Shared login form ────────────────────────────────────────────────────────

function LoginForm({
	next,
	defaultUsername,
	error,
}: {
	next: string;
	defaultUsername?: string;
	error?: string;
}) {
	return (
		<AdminLayout title="Sign In" minimal>
			<div className="min-h-screen flex items-center justify-center bg-gray-100">
				<form
					method="POST"
					action="/admin/login"
					className="bg-white p-8 rounded-lg shadow-md w-full max-w-sm space-y-5"
				>
					<div>
						<h1 className="text-xl font-bold text-gray-900">Admin</h1>
						<p className="text-gray-500 text-sm mt-1">Sign in to continue</p>
					</div>

					{error && (
						<p className="bg-red-50 border border-red-200 text-red-700 rounded px-3 py-2 text-sm">
							{error}
						</p>
					)}

					<input type="hidden" name="next" value={next} />

					<div className="space-y-1">
						<label
							htmlFor="login-username"
							className="block text-sm font-medium text-gray-700"
						>
							Username
						</label>
						<input
							id="login-username"
							name="username"
							type="text"
							required
							defaultValue={defaultUsername ?? ""}
							className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<div className="space-y-1">
						<label
							htmlFor="login-password"
							className="block text-sm font-medium text-gray-700"
						>
							Password
						</label>
						<input
							id="login-password"
							name="password"
							type="password"
							required
							className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>

					<button
						type="submit"
						className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 transition-colors font-medium"
					>
						Sign In
					</button>
				</form>
			</div>
		</AdminLayout>
	);
}
