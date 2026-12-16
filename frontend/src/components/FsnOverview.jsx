const SEGMENTS = [
	{ key: "non_moving", label: "Non-moving", color: "#b91c1c" },
	{ key: "slow", label: "Slow", color: "#b45309" },
	{ key: "fast", label: "Fast", color: "#047857" },
	{ key: "new", label: "New", color: "#9ca3af" },
];

const RADIUS = 40;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const FsnOverview = ({ fsn, deadStock, formatPrice }) => {
	const total = SEGMENTS.reduce((sum, s) => sum + fsn[s.key].products, 0);
	const tiedUp = fsn.non_moving.stock_value;

	// each segment is an arc: its length is its share of all products
	let offset = 0;
	const arcs = SEGMENTS.map((s) => {
		const length = total ? (fsn[s.key].products / total) * CIRCUMFERENCE : 0;
		const arc = { ...s, length, offset };
		offset += length;
		return arc;
	});

	return (
		<div className='grid grid-cols-1 gap-4 lg:grid-cols-5'>
			{/* Donut */}
			<section className='card p-5 lg:col-span-2'>
				<h3 className='font-semibold text-gray-900'>Stock by movement</h3>
				<p className='text-sm text-gray-500'>Share of products in each FSN class</p>
				<div className='mt-4 flex items-center gap-6'>
					<svg viewBox='0 0 100 100' className='h-36 w-36 shrink-0 -rotate-90' role='img' aria-label='FSN breakdown'>
						<circle cx='50' cy='50' r={RADIUS} fill='none' stroke='#f3f4f6' strokeWidth='14' />
						{arcs.map((a) =>
							a.length > 0 ? (
								<circle
									key={a.key}
									cx='50'
									cy='50'
									r={RADIUS}
									fill='none'
									stroke={a.color}
									strokeWidth='14'
									strokeDasharray={`${a.length} ${CIRCUMFERENCE - a.length}`}
									strokeDashoffset={-a.offset}
								/>
							) : null
						)}
					</svg>
					<ul className='space-y-1.5 text-sm'>
						{SEGMENTS.map((s) => (
							<li key={s.key} className='flex items-center gap-2'>
								<span className='h-2.5 w-2.5 shrink-0 rounded-full' style={{ backgroundColor: s.color }} />
								<span className='text-gray-700'>{s.label}</span>
								<span className='font-semibold tabular-nums text-gray-900'>{fsn[s.key].products}</span>
							</li>
						))}
						<li className='pt-1 text-xs text-gray-500'>{total} products in total</li>
					</ul>
				</div>
			</section>

			{/* Dead stock */}
			<section className='card lg:col-span-3'>
				<div className={`px-5 py-4 ${deadStock.length > 0 ? "border-b border-gray-200" : ""}`}>
					<h3 className='font-semibold text-gray-900'>Dead stock</h3>
					<p className='text-sm text-gray-500'>
						{deadStock.length === 0
							? "No product has gone 30 days without a sale."
							: `${formatPrice(tiedUp)} is tied up in products with no sales in 30 days.`}
					</p>
				</div>
				{deadStock.length > 0 && (
					<ul className='divide-y divide-gray-100'>
						{deadStock.slice(0, 5).map((d) => (
							<li key={d.product._id} className='flex items-center justify-between gap-4 px-5 py-3'>
								<div className='flex min-w-0 items-center gap-3'>
									<img src={d.product.image} alt='' className='h-9 w-9 shrink-0 border border-gray-200 object-cover' />
									<div className='min-w-0'>
										<p className='truncate text-sm font-medium text-gray-900'>{d.product.name}</p>
										<p className='text-xs text-gray-500'>
											{d.days_since_last_sale === null ? "Never sold" : `Last sold ${d.days_since_last_sale} days ago`}
										</p>
									</div>
								</div>
								<div className='shrink-0 text-right text-sm'>
									<p className='font-semibold tabular-nums text-gray-900'>{formatPrice(d.stock_value)}</p>
									<p className='text-xs text-gray-500'>{d.stock} units</p>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
};
export default FsnOverview;