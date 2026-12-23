const OPTIONS = [
	{ id: "women", label: "Women" },
	{ id: "men", label: "Men" },
	{ id: "kids", label: "Kids" },
];

// "Women + Men", "All", ... for the category list
export const categoryGenderLabel = (genders) =>
	!genders?.length || genders.length === OPTIONS.length
		? "All"
		: OPTIONS.filter((o) => genders.includes(o.id))
				.map((o) => o.label)
				.join(" + ");

// multi-select: tick one, two or all three; value/onChange are arrays like ["women", "kids"]
const CategoryGenderPicker = ({ value, onChange }) => {
	const toggle = (id) => onChange(value.includes(id) ? value.filter((g) => g !== id) : [...value, id]);

	return (
		<div>
			<span className='label'>Gender</span>
			<div className='mt-1 flex flex-wrap gap-2'>
				{OPTIONS.map((o) => {
					const on = value.includes(o.id);
					return (
						<button
							key={o.id}
							type='button'
							aria-pressed={on}
							onClick={() => toggle(o.id)}
							className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
								on
									? "border-brand-600 bg-brand-50 text-brand-700"
									: "border-gray-300 text-gray-600 hover:border-gray-400"
							}`}
						>
							{o.label}
						</button>
					);
				})}
			</div>
			<p className={`mt-1 text-xs ${value.length === 0 ? "text-red-600" : "text-gray-500"}`}>
				{value.length === 0 ? "Pick at least one" : `Shows under ${categoryGenderLabel(value)}`}
			</p>
		</div>
	);
};

export default CategoryGenderPicker;