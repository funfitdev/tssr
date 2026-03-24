/**
 * housekeep — watch src/ and scripts/ for changes, then re-run biome + tsc.
 * Run with:  bun run housekeep
 */

import { watch } from "node:fs";
import { spawn } from "bun";

const DIRS = ["src", "scripts"];
const DEBOUNCE_MS = 300;

let timer: Timer | null = null;
let running = false;

async function check() {
	if (running) return;
	running = true;
	console.log("\n── housekeep ─────────────────────────────────────────");

	const biome = spawn(["bunx", "biome", "check", "src/", "scripts/"], {
		stdout: "inherit",
		stderr: "inherit",
	});
	await biome.exited;

	const tsc = spawn(["bun", "x", "tsc", "--noEmit"], {
		stdout: "inherit",
		stderr: "inherit",
	});
	await tsc.exited;

	const ok = biome.exitCode === 0 && tsc.exitCode === 0;
	console.log(ok ? "✓ all checks passed" : "✗ checks failed");
	running = false;
}

function schedule() {
	if (timer) clearTimeout(timer);
	timer = setTimeout(check, DEBOUNCE_MS);
}

for (const dir of DIRS) {
	watch(dir, { recursive: true }, (_, filename) => {
		if (filename?.endsWith(".ts") || filename?.endsWith(".tsx")) schedule();
	});
}

console.log(`housekeep watching ${DIRS.join(", ")} — Ctrl+C to stop`);
await check(); // run immediately on start

// Keep the process alive
await new Promise(() => {});
