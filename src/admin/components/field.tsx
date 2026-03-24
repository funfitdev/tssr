import type { FieldDef } from "#/admin/registry";

type Props = {
	field: FieldDef;
	value?: unknown;
	error?: string;
};

export function Field({ field, value, error }: Props) {
	const base =
		"w-full border rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";
	const errClass = error ? "border-red-400" : "border-gray-300";

	const inputId = `field-${field.name}`;

	return (
		<div className="space-y-1">
			<label
				htmlFor={inputId}
				className="block text-sm font-medium text-gray-700"
			>
				{field.label}
				{field.required && <span className="text-red-500 ml-1">*</span>}
			</label>

			{field.type === "boolean" ? (
				<div className="flex items-center gap-2">
					<input
						id={inputId}
						type="checkbox"
						name={field.name}
						value="1"
						defaultChecked={Boolean(value) && value !== "0" && value !== 0}
						disabled={field.readonly}
						className="h-4 w-4 rounded border-gray-300 text-blue-600"
					/>
					<span className="text-gray-500 text-xs">{field.label}</span>
				</div>
			) : field.type === "select" && field.choices ? (
				<select
					id={inputId}
					name={field.name}
					defaultValue={String(value ?? "")}
					disabled={field.readonly}
					className={`${base} ${errClass}`}
				>
					<option value="">— Select —</option>
					{field.choices.map((c) => (
						<option key={c.value} value={c.value}>
							{c.label}
						</option>
					))}
				</select>
			) : field.type === "textarea" ? (
				<textarea
					id={inputId}
					name={field.name}
					defaultValue={String(value ?? "")}
					readOnly={field.readonly}
					rows={4}
					className={`${base} ${errClass}`}
				/>
			) : (
				<input
					id={inputId}
					type={field.type}
					name={field.name}
					defaultValue={field.type === "password" ? "" : String(value ?? "")}
					readOnly={field.readonly}
					required={field.required}
					placeholder={
						field.type === "password" && !field.required
							? "Leave blank to keep current"
							: undefined
					}
					className={`${base} ${errClass}`}
				/>
			)}

			{error && <p className="text-red-500 text-xs">{error}</p>}
		</div>
	);
}
