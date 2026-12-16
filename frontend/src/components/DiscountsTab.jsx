import { useCallback, useEffect, useState } from "react";
import axios from "../lib/axios";
import toast from "react-hot-toast";
import { Check, PackageX, Rabbit, RefreshCw, Snail, Sparkles, Truck, Undo2, X } from "lucide-react";
import LoadingSpinner from "./LoadingSpinner";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import FsnOverview from "./FsnOverview";

const FSN_CARDS = [
	{ key: "non_moving", label: "Non-moving", note: "No sales in 30 days", icon: PackageX },
	{ key: "slow", label: "Slow", note: "More than 30 days of stock", icon: Snail },
	{ key: "fast", label: "Fast", note: "Sells out within 30 days", icon: Rabbit },
	{ key: "new", label: "New", note: "Listed under 14 days ago", icon: Sparkles },
];
const FILTERS = [
	{ id: "all", label: "All" },
	{ id: "non_moving", label: "Non-moving" },
	{ id: "slow", label: "Slow" },
];
const FSN_STYLES = {
	non_moving: "bg-red-50 text-red-700",
	slow: "bg-amber-50 text-amber-800",
	fast: "bg-emerald-50 text-emerald-700",
	new: "bg-brand-50 text-brand-700",
};
const FSN_LABELS = { non_moving: "Non-moving", slow: "Slow", fast: "Fast", new: "New" };
const PRIORITY_STYLES = {
	high: "bg-red-50 text-red-700",
	medium: "bg-amber-50 text-amber-800",
	low: "bg-gray-100 text-gray-700",
};

const formatDate = (value) =>
	value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

const DiscountsTab = () => {
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [isLoading, setIsLoading] = useState(true);
	const [filter, setFilter] = useState("all");
	const [busyId, setBusyId] = useState(null); // product or decision id being acted on
	const { formatPrice } = useCurrencyStore();

	const fetchSuggestions = useCallback(async () => {
		setIsLoading(true);
		setError("");
		try {
			const res = await axios.get("/discounts");
			setData(res.data);
		} catch (err) {
			setError(err.response?.data?.error || err.response?.data?.message || err.message);
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchSuggestions();
	}, [fetchSuggestions]);

	// one helper for accept, reject and undo: call the route, show the message, reload the lists
	const act = async (id, url) => {
		setBusyId(id);
		try {
			const res = await axios.post(url);
			toast.success(res.data.message);
		} catch (err) {
			toast.error(err.response?.data?.message || "Something went wrong");
		} finally {
			setBusyId(null);
			fetchSuggestions();
		}
	};

	const accept = (s) => act(s.product._id, `/discounts/${s.product._id}/accept`);
	const reject = (s) => act(s.product._id, `/discounts/${s.product._id}/reject`);
	const undo = (decision) => act(decision._id, `/discounts/decisions/${decision._id}/undo`);

	if (isLoading && !data) return <LoadingSpinner fullScreen={false} />;

	if (error && !data) {
		return (
			<div className='card p-6'>
				<p className='font-semibold text-gray-900'>The Discount Engine is not reachable</p>
				<p className='mt-1 text-sm text-gray-600'>{error}</p>
				<p className='mt-4 text-sm text-gray-700'>Start it from the analytics-service folder, then try again:</p>
				<pre className='mt-2 overflow-x-auto bg-gray-50 p-3 text-xs text-gray-800'>
					.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
				</pre>
				<button onClick={fetchSuggestions} className='btn-secondary mt-4'>
					Try again
				</button>
			</div>
		);
	}

	const suggestions = data.suggestions.filter((s) => filter === "all" || s.fsn === filter);

	return (
		<div className='space-y-6'>
			<div className='flex flex-wrap items-end justify-between gap-4'>
				<div>
					<h2 className='text-lg font-semibold text-gray-900'>Discounts</h2>
					<p className='mt-1 text-sm text-gray-600'>
						Suggestions from the Discount Engine, based on how fast each product sells (FSN analysis). You decide:
						accept to change the price, or reject to hide the suggestion for {data.rules.reject_snooze_days} days.
					</p>
				</div>
				<button
					onClick={fetchSuggestions}
					disabled={isLoading}
					className='flex h-9 w-9 items-center justify-center rounded-sm border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50'
					aria-label='Refresh suggestions'
				>
					<RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
				</button>
			</div>

			{/* FSN summary */}
			<div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'>
				{FSN_CARDS.map(({ key, label, note, icon: Icon }) => (
					<div key={key} className='card flex items-center justify-between p-5'>
						<div>
							<p className='text-sm font-medium text-gray-600'>{label}</p>
							<p className='mt-1 text-2xl font-bold tabular-nums text-gray-900'>{data.fsn[key].products}</p>
							<p className='mt-0.5 text-xs text-gray-500'>{note}</p>
							<p className='text-xs text-gray-500'>{formatPrice(data.fsn[key].stock_value)} of stock</p>
						</div>
						<span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${FSN_STYLES[key]}`}>
							<Icon className='h-5 w-5' />
						</span>
					</div>
				))}
			</div>

			<FsnOverview fsn={data.fsn} deadStock={data.dead_stock || []} formatPrice={formatPrice} />
			{/* Restock alerts for fast movers */}
			{data.restock.length > 0 && (
				<section className='card'>
					<div className='border-b border-gray-200 px-5 py-4'>
						<h3 className='font-semibold text-gray-900'>Restock soon</h3>
						<p className='text-sm text-gray-500'>Fast movers that will run out within 14 days. These get no discount.</p>
					</div>
					<ul className='divide-y divide-gray-100'>
						{data.restock.map((r) => (
							<li key={r.product._id} className='flex items-center justify-between gap-4 px-5 py-3'>
								<ProductCell product={r.product} subtitle={r.product.vendor_name} />
								<div className='shrink-0 text-right text-sm'>
									<p className='inline-flex items-center gap-1.5 font-semibold text-emerald-700'>
										<Truck className='h-4 w-4' /> Restock about {r.suggested_restock_units} units
									</p>
									<p className='text-gray-500'>{r.reason}</p>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}

			{/* Suggestions with Accept / Reject */}
			<section className='card'>
				<div className='flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4'>
					<div>
						<h3 className='font-semibold text-gray-900'>Suggested discounts</h3>
						<p className='text-sm text-gray-500'>
							{data.summary.suggestions} waiting for a decision: {data.summary.high} high, {data.summary.medium} medium,{" "}
							{data.summary.low} low priority
						</p>
					</div>
					<div className='flex rounded-sm border border-gray-300 bg-white p-0.5' role='group' aria-label='Filter'>
						{FILTERS.map((f) => (
							<button
								key={f.id}
								onClick={() => setFilter(f.id)}
								aria-pressed={filter === f.id}
								className={`px-3 py-1.5 text-sm font-medium ${
									filter === f.id ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"
								}`}
							>
								{f.label}
							</button>
						))}
					</div>
				</div>

				{suggestions.length === 0 ? (
					<p className='px-5 py-8 text-sm text-gray-600'>No suggestions waiting in this group.</p>
				) : (
					<div className='overflow-x-auto'>
						<table className='min-w-full text-sm'>
							<thead className='text-left text-xs uppercase tracking-wider text-gray-500'>
								<tr>
									<th className='px-5 py-3 font-semibold'>Product</th>
									<th className='px-5 py-3 font-semibold'>Class</th>
									<th className='px-5 py-3 text-right font-semibold'>Stock</th>
									<th className='px-5 py-3 font-semibold'>Suggestion</th>
									<th className='px-5 py-3 font-semibold'>Why</th>
									<th className='px-5 py-3 font-semibold'>Decision</th>
								</tr>
							</thead>
							<tbody className='divide-y divide-gray-100 align-top'>
								{suggestions.map((s) => {
									const busy = busyId === s.product._id;
									return (
										<tr key={s.product._id}>
											<td className='px-5 py-3'>
												<ProductCell product={s.product} subtitle={s.product.vendor_name} />
											</td>
											<td className='px-5 py-3'>
												<span className={`whitespace-nowrap px-2 py-0.5 text-xs font-semibold ${FSN_STYLES[s.fsn]}`}>
													{FSN_LABELS[s.fsn]}
												</span>
											</td>
											<td className='px-5 py-3 text-right tabular-nums text-gray-900'>{s.metrics.stock}</td>
											<td className='whitespace-nowrap px-5 py-3'>
												<p className='font-semibold text-gray-900'>
													{s.suggested_discount_pct}% off{" "}
													<span className={`ml-1 px-1.5 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[s.priority]}`}>
														{s.priority}
													</span>
												</p>
												<p className='mt-1 tabular-nums'>
													<span className='text-gray-400 line-through'>{formatPrice(s.current_price)}</span>{" "}
													<span className='font-semibold text-gray-900'>{formatPrice(s.suggested_price)}</span>
												</p>
											</td>
											<td className='min-w-[16rem] px-5 py-3 text-gray-600'>
												<ul className='space-y-0.5'>
													{s.reasons.map((reason) => (
														<li key={reason}>{reason}</li>
													))}
												</ul>
											</td>
											<td className='whitespace-nowrap px-5 py-3'>
												<div className='flex gap-2'>
													<button
														onClick={() => accept(s)}
														disabled={busy}
														className='inline-flex items-center gap-1 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-700 disabled:opacity-50'
													>
														<Check className='h-3.5 w-3.5' /> Accept
													</button>
													<button
														onClick={() => reject(s)}
														disabled={busy}
														className='inline-flex items-center gap-1 rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50'
													>
														<X className='h-3.5 w-3.5' /> Reject
													</button>
												</div>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}
			</section>

			{/* Accepted discounts, with Undo */}
			{data.accepted.length > 0 && (
				<section className='card'>
					<div className='border-b border-gray-200 px-5 py-4'>
						<h3 className='font-semibold text-gray-900'>Discounts applied</h3>
						<p className='text-sm text-gray-500'>Undo puts the original price back.</p>
					</div>
					<ul className='divide-y divide-gray-100'>
						{data.accepted.map((d) => (
							<li key={d._id} className='flex flex-wrap items-center justify-between gap-4 px-5 py-3'>
								<ProductCell
									product={d.product}
									subtitle={`${d.discountPercentage}% off, accepted ${formatDate(d.createdAt)}${
										d.decidedBy?.name ? ` by ${d.decidedBy.name}` : ""
									}`}
								/>
								<div className='flex items-center gap-4'>
									<p className='text-sm tabular-nums'>
										<span className='text-gray-400 line-through'>{formatPrice(d.originalPrice)}</span>{" "}
										<span className='font-semibold text-gray-900'>{formatPrice(d.newPrice)}</span>
									</p>
									<UndoButton onClick={() => undo(d)} disabled={busyId === d._id} />
								</div>
							</li>
						))}
					</ul>
				</section>
			)}

			{/* Rejected suggestions, with Undo */}
			{data.rejected.length > 0 && (
				<section className='card'>
					<div className='border-b border-gray-200 px-5 py-4'>
						<h3 className='font-semibold text-gray-900'>Rejected suggestions</h3>
						<p className='text-sm text-gray-500'>Hidden for a while. Undo brings the suggestion back now.</p>
					</div>
					<ul className='divide-y divide-gray-100'>
						{data.rejected.map((d) => (
							<li key={d._id} className='flex flex-wrap items-center justify-between gap-4 px-5 py-3'>
								<ProductCell
									product={d.product}
									subtitle={`${d.discountPercentage}% suggestion hidden until ${formatDate(d.snoozeUntil)}`}
								/>
								<UndoButton onClick={() => undo(d)} disabled={busyId === d._id} />
							</li>
						))}
					</ul>
				</section>
			)}

			<details className='card p-5 text-sm text-gray-700'>
				<summary className='cursor-pointer font-medium'>How suggestions are made</summary>
				<div className='mt-3 space-y-2 leading-relaxed'>
					<p>
						<strong>Non-moving</strong> (no sales in 30 days): more than 20 in stock 25%, 6 to 20 in stock 15%, 5 or fewer
						10%, plus 10% more if unsold for 60+ days.
					</p>
					<p>
						<strong>Slow</strong> (more than 30 days of stock at the current pace): over 90 days 20%, 60 to 90 days 15%,
						30 to 60 days 10%.
					</p>
					<p>
						<strong>Fast</strong> products get no discount, only a restock alert. <strong>New</strong> products are too
						new to judge. Discounts are capped at {data.rules.max_discount_pct}%.
					</p>
				</div>
			</details>
		</div>
	);
};
export default DiscountsTab;

const ProductCell = ({ product, subtitle }) => (
	<div className='flex min-w-0 items-center gap-3'>
		<img src={product.image} alt='' className='h-10 w-10 shrink-0 border border-gray-200 object-cover' />
		<div className='min-w-0'>
			<p className='truncate font-medium text-gray-900'>{product.name}</p>
			{subtitle && <p className='truncate text-xs text-gray-500'>{subtitle}</p>}
		</div>
	</div>
);

const UndoButton = ({ onClick, disabled }) => (
	<button
		onClick={onClick}
		disabled={disabled}
		className='inline-flex items-center gap-1 rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50'
	>
		<Undo2 className='h-3.5 w-3.5' /> Undo
	</button>
);