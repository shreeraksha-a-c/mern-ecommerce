const OPTIONS = [
	{ id: "women", label: "Women", genders: ["women"], hint: "Shows under Women only" },
	{ id: "men", label: "Men", genders: ["men"], hint: "Shows under Men only" },
	{ id: "kids", label: "Kids", genders: ["kids"], hint: "Shows under Kids only" },
	{ id: "unisex", label: "Unisex", genders: ["women", "men"], hint: "Shows under Women and Men" },
];

// stored genders array -> which single option it is. Anything that isn't exactly one
// department (missing, women+men, the old all-three default) counts as unisex.
const toOption = (genders = []) =>
	genders.length === 1 ? OPTIONS.find((o) => o.id === genders[0]) ?? OPTIONS[3] : OPTIONS[3];

// use this for initial state so old products save as a clean option
export const normalizeGenders = (genders) => toOption(genders).genders;

// single choice; value/onChange are still genders arrays, e.g. ["women", "men"]
const GenderPicker = ({ value, onChange }) => {
	const selected = toOption(value);

	return (
		<div>
			<span className='label'>Gender</span>
			<div className='mt-1 flex flex-wrap gap-2' role='radiogroup' aria-label='Gender'>
				{OPTIONS.map((o) => {
					const on = selected.id === o.id;
					return (
						<button
							key={o.id}
							type='button'
							role='radio'
							aria-checked={on}
							onClick={() => onChange(o.genders)}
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
			<p className='mt-1 text-xs text-gray-500'>{selected.hint}</p>
		</div>
	);
};

export default GenderPicker;