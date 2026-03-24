export {};

const procs = [
	Bun.spawn(["bun", "run", "--watch", "src/server.tsx"], {
		stdout: "inherit",
		stderr: "inherit",
		env: { ...process.env, FORCE_COLOR: "1" },
	}),
	Bun.spawn(
		[
			"bunx",
			"@tailwindcss/cli",
			"-i",
			"src/styles.css",
			"-o",
			"public/styles.css",
			"--watch",
		],
		{ stdout: "inherit", stderr: "inherit" },
	),
];

process.on("SIGINT", () => {
	for (const p of procs) p.kill();
	process.exit(0);
});

// Keep alive until Ctrl+C
await new Promise(() => {});
