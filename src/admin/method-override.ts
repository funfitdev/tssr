const OVERRIDE_METHODS = new Set(["PUT", "PATCH", "DELETE"]);

/**
 * If the request is a POST containing a `_method` field, return a new Request
 * with that method. HTML forms can only send GET/POST, so this lets forms issue
 * PUT/PATCH/DELETE by adding a hidden input:
 *
 *   <input type="hidden" name="_method" value="DELETE" />
 */
export async function applyMethodOverride(req: Request): Promise<Request> {
	if (req.method.toUpperCase() !== "POST") return req;

	const cloned = req.clone();
	let formData: FormData;
	try {
		formData = await cloned.formData();
	} catch {
		return req;
	}

	const override = formData.get("_method");
	if (typeof override !== "string") return req;
	const upper = override.toUpperCase();
	if (!OVERRIDE_METHODS.has(upper)) return req;

	// Re-encode form data without the _method field
	const cleaned = new FormData();
	for (const [key, value] of formData.entries()) {
		if (key !== "_method") cleaned.append(key, value);
	}

	return new Request(req.url, {
		method: upper,
		headers: req.headers,
		body: cleaned,
	});
}
