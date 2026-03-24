export type FieldType =
	| "text"
	| "email"
	| "password"
	| "number"
	| "boolean"
	| "select"
	| "textarea"
	| "datetime";

export type FieldDef = {
	name: string;
	label: string;
	type: FieldType;
	required?: boolean;
	readonly?: boolean;
	choices?: { value: string; label: string }[];
};

export type ListColumn = {
	key: string;
	label: string;
	sortable?: boolean;
	render?: (row: Record<string, unknown>) => string;
};

export type ListFilter = {
	key: string;
	label: string;
	choices: { value: string; label: string }[];
};

export interface ModelAdmin {
	label: string;
	labelPlural: string;
	listColumns: ListColumn[];
	listFilters?: ListFilter[];
	searchFields?: string[];
	defaultOrdering?: string;
	perPage?: number;

	list(opts: {
		search?: string;
		filters?: Record<string, string>;
		orderBy?: string;
		page: number;
		perPage: number;
	}): Promise<{ rows: Record<string, unknown>[]; total: number }>;

	get(id: string): Promise<Record<string, unknown> | null>;

	getFields(id?: string): Promise<FieldDef[]>;

	create(
		data: FormData,
	): Promise<{ id: string; errors?: Record<string, string> }>;

	update(
		id: string,
		data: FormData,
	): Promise<{ errors?: Record<string, string> }>;

	delete(id: string): Promise<void>;

	repr(row: Record<string, unknown>): string;
}

const registry = new Map<string, ModelAdmin>();

export function registerModel(resource: string, admin: ModelAdmin): void {
	if (registry.has(resource))
		throw new Error(`Admin resource "${resource}" is already registered`);
	registry.set(resource, admin);
}

export function getModelAdmin(resource: string): ModelAdmin | null {
	return registry.get(resource) ?? null;
}

export function getAllResources(): { resource: string; admin: ModelAdmin }[] {
	return [...registry.entries()].map(([resource, admin]) => ({
		resource,
		admin,
	}));
}
