import { useEffect, useState } from "react";
import axios from "../lib/axios";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import { getCategoryName } from "../lib/categories";
import LoadingSpinner from "./LoadingSpinner";
import { Info } from "lucide-react";

const th = "px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500";

// column header with a small explanation that pops up on hover / keyboard focus
const Th = ({ children, tip, align = "left" }) => (
	<th className={th}>
		{tip ? (
			<span tabIndex={0} className='group relative inline-flex cursor-help items-center gap-1 outline-none'>
				{children}
				<Info size={12} className='text-gray-400' />
				<span
					role='tooltip'
					className={`pointer-events-none absolute top-full z-20 mt-2 w-56 rounded-lg bg-gray-900 px-3 py-2 text-xs font-normal normal-case leading-snug tracking-normal text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100 ${
						align === "right" ? "right-0" : "left-0"
					}`}
				>
					{tip}
				</span>
			</span>
		) : (
			children
		)}
	</th>
);

// url: "/products/insights" (admin, all products) or "/products/insights/mine" (vendor, own products)
const TrendsTable = ({ url }) => {
	const { formatPrice } = useCurrencyStore();
	const [rows, setRows] = useState([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);

	useEffect(() => {
		axios
			.get(url)
			.then((res) => setRows(res.data))
			.catch((err) => setError(err.response?.data?.message || "Could not load trends"))
			.finally(() => setLoading(false));
	}, [url]);

	if (loading) return <LoadingSpinner fullScreen={false} />;
	if (error) return <p className='rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800'>{error}</p>;

	const stats = [
		{ label: "Sold in last 30 days", value: rows.filter((r) => r.unitsSold30d > 0).length },
		{ label: "Trending", value: rows.filter((r) => r.isTrending).length },
		{ label: "Bestsellers", value: rows.filter((r) => r.isBestseller).length },
	];

	return (
		<div className='space-y-4'>
			<div className='grid grid-cols-3 gap-3'>
				{stats.map((s) => (
					<div key={s.label} className='rounded-xl border border-gray-200 bg-white p-4'>
						<p className='text-xs text-gray-500'>{s.label}</p>
						<p className='mt-1 text-2xl font-semibold text-gray-900'>{s.value}</p>
					</div>
				))}
			</div>

			<div className='overflow-hidden rounded-xl border border-gray-200 bg-white'>
				{rows.length === 0 ? (
					<p className='p-6 text-center text-sm text-gray-500'>No sales in the last 30 days yet.</p>
				) : (
					<div className='overflow-x-auto'>
						<table className='min-w-full divide-y divide-gray-200 text-sm'>
							<thead className='bg-gray-50'>
								<tr>
									<th className={th}>Product</th>
									<Th tip='Units left in stock right now.'>Stock</Th>
									<Th tip='Total units sold in the last 30 days.'>Units (30d)</Th>
									<Th tip='Units sold × price over the last 30 days.'>Revenue (30d)</Th>
									<Th tip='Units sold in the past 7 days.'>Last 7d</Th>
									<Th
										tip="How this week's sales compare with the week before. '+' means selling faster,  '−' means slower, 0% means the same pace."
										align='right'
									>
										Growth
									</Th>
									<Th
										tip='Trending: at least 3 sold in the last 7 days and 50%+ growth. Bestseller: one of the top sellers of the last 30 days.'
										align='right'
									>
										Status
									</Th>
								</tr>
							</thead>
							<tbody className='divide-y divide-gray-100'>
								{rows.map((p) => (
									<tr key={p._id} className='hover:bg-gray-50'>
										<td className='px-4 py-3'>
											<div className='flex items-center gap-3'>
												<img src={p.image} alt={p.name} className='h-10 w-10 rounded-lg border border-gray-200 object-cover' />
												<div>
													<p className='font-medium text-gray-900'>{p.name}</p>
													<p className='text-xs text-gray-500'>{getCategoryName(p.category)}</p>
												</div>
											</div>
										</td>
										<td className='px-4 py-3 text-gray-600'>{p.stock}</td>
										<td className='px-4 py-3 font-semibold text-gray-900'>{p.unitsSold30d}</td>
										<td className='px-4 py-3 text-gray-900'>{formatPrice(p.revenue30d)}</td>
										<td className='px-4 py-3 text-gray-600'>{p.recent7d}</td>
										<td
											className={`px-4 py-3 font-medium ${
												p.growthPct > 0 ? "text-emerald-600" : p.growthPct < 0 ? "text-red-600" : "text-gray-500"
											}`}
										>
											{p.recent7d === 0 && p.prev7d === 0 ? "—" : `${p.growthPct > 0 ? "+" : ""}${Math.round(p.growthPct)}%`}
										</td>
										<td className='px-4 py-3'>
											<div className='flex flex-wrap gap-1'>
												{p.isTrending && (
													<span className='rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700'>Trending</span>
												)}
												{p.isBestseller && (
													<span className='rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800'>Bestseller</span>
												)}
												{!p.isTrending && !p.isBestseller && <span className='text-xs text-gray-400'>—</span>}
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>
		</div>
	);
};

export default TrendsTable;