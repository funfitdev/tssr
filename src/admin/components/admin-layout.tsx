import type React from "react";
import { getAllResources } from "#/admin/registry";

type Props = {
	title: string;
	children: React.ReactNode;
	minimal?: boolean;
	currentResource?: string;
	username?: string;
};

export default function AdminLayout({
	title,
	children,
	minimal,
	currentResource,
	username,
}: Props) {
	const resources = minimal ? [] : getAllResources();

	return (
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<title>{title} — Admin</title>
				<link rel="stylesheet" href="/public/styles.css" />
			</head>
			<body className="bg-gray-100 text-gray-900 text-sm">
				{minimal ? (
					children
				) : (
					<div className="flex min-h-screen">
						<nav className="w-56 bg-gray-900 text-gray-100 flex flex-col shrink-0">
							<a
								href="/admin"
								className="px-4 py-4 font-bold text-white text-base border-b border-gray-700 hover:bg-gray-800"
							>
								⚙ Admin
							</a>
							<div className="flex-1 py-3 overflow-y-auto">
								{resources.map(({ resource, admin }) => (
									<a
										key={resource}
										href={`/admin/${resource}`}
										className={`block px-4 py-2 hover:bg-gray-700 ${
											currentResource === resource
												? "bg-gray-700 font-medium text-white"
												: "text-gray-300"
										}`}
									>
										{admin.labelPlural}
									</a>
								))}
							</div>
							{username && (
								<div className="p-4 border-t border-gray-700 text-xs text-gray-400">
									<p className="mb-2 truncate">{username}</p>
									<form method="POST" action="/admin/logout">
										<button
											type="submit"
											className="hover:text-white transition-colors"
										>
											Sign out →
										</button>
									</form>
								</div>
							)}
						</nav>

						<main className="flex-1 overflow-auto flex flex-col min-h-screen">
							<header className="bg-white border-b px-6 py-3 shrink-0">
								<h1 className="font-semibold text-base">{title}</h1>
							</header>
							<div className="p-6 flex-1">{children}</div>
						</main>
					</div>
				)}
			</body>
		</html>
	);
}
