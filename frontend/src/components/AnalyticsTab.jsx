import { useEffect, useMemo, useState } from "react";
import axios from "../lib/axios";
import { Users, Package, ShoppingCart, Banknote } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import LoadingSpinner from "./LoadingSpinner";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import { useEffect, useMemo, useState } from "react";

const CHART_COLOR = "#4f46e5"; // brand-600, validated against the white surface
// "2026-10-29" -> "29 Oct"
const formatDate = (iso) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const RANGE_OPTIONS = [
	{ id: "7", label: "Last 7 days" },
	{ id: "30", label: "Last 30 days" },
	{ id: "90", label: "Last 90 days" },
	{ id: "custom", label: "Custom" },
];

const AnalyticsTab = () => {
	const [analyticsData, setAnalyticsData] = useState({
		users: 0,
		products: 0,
		totalSales: 0,
		totalRevenue: 0,
	});
	const [isLoading, setIsLoading] = useState(true);
	const [dailySalesData, setDailySalesData] = useState([]);
	const { formatPrice, timeZone } = useCurrencyStore();
	const [preset, setPreset] = useState("7");
	const [custom, setCustom] = useState({ from: "", to: "" });
	const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local

	const range = useMemo(() => {
		if (preset === "custom") {
			if (!custom.from || !custom.to) return null;
			return {
				from: new Date(`${custom.from}T00:00:00`).toISOString(),
				to: new Date(`${custom.to}T23:59:59.999`).toISOString(),
			};
		}
		const from = new Date();
		from.setDate(from.getDate() - (Number(preset) - 1));
		from.setHours(0, 0, 0, 0);
		return { from: from.toISOString(), to: new Date().toISOString() };
	}, [preset, custom.from, custom.to]);

	const rangeLabel =
		preset === "custom"
			? custom.from && custom.to
				? `${formatDate(custom.from)} – ${formatDate(custom.to)}`
				: "the selected dates"
			: `the last ${preset} days`;

	useEffect(() => {
		if (!range) return; // custom range not filled in yet
		const fetchAnalyticsData = async () => {
			try {
				const response = await axios.get("/analytics", { params: { tz: timeZone, ...range } });
				setAnalyticsData(response.data.analyticsData);
				setDailySalesData(response.data.dailySalesData);
			} catch (error) {
				toast.error(error.response?.data?.message || "Couldn't load analytics");
			} finally {
				setIsLoading(false);
			}
		};
		fetchAnalyticsData();
	}, [range, timeZone]);

	if (isLoading) {
		return <LoadingSpinner fullScreen={false} />;
	}

	return (
		<div className='space-y-6'>
			<div className='card flex flex-wrap items-center gap-3 p-4'>
				<div className='flex gap-1 rounded-lg bg-gray-100 p-1'>
					{RANGE_OPTIONS.map((p) => (
						<button
							key={p.id}
							onClick={() => setPreset(p.id)}
							className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
								preset === p.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
							}`}
						>
							{p.label}
						</button>
					))}
				</div>
				{preset === "custom" && (
					<div className='flex items-center gap-2 text-sm text-gray-600'>
						<input
							type='date'
							max={custom.to || today}
							value={custom.from}
							onChange={(e) => setCustom({ ...custom, from: e.target.value })}
							className='input w-auto py-1.5 text-xs'
						/>
						<span>to</span>
						<input
							type='date'
							min={custom.from}
							max={today}
							value={custom.to}
							onChange={(e) => setCustom({ ...custom, to: e.target.value })}
							className='input w-auto py-1.5 text-xs'
						/>
					</div>
				)}
				<p className='ml-auto text-xs text-gray-500'>Sales and revenue cover {rangeLabel}.</p>
			</div>
			<div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'>
				<AnalyticsCard title='Total users' value={analyticsData.users.toLocaleString()} icon={Users} />
				<AnalyticsCard title='Total products' value={analyticsData.products.toLocaleString()} icon={Package} />
				<AnalyticsCard title='Total sales' value={analyticsData.totalSales.toLocaleString()} icon={ShoppingCart} />
				<AnalyticsCard
					title='Total revenue'
					//value={`$${analyticsData.totalRevenue.toLocaleString()}`}
					value={formatPrice(analyticsData.totalRevenue)}
					icon={Banknote}
				/>
			</div>

			{/* Sales and revenue have different scales, so each gets its own chart rather than a dual axis */}
			<div className='grid gap-6 xl:grid-cols-2'>
			<TrendChart title='Daily sales' subtitle={`Orders per day, ${rangeLabel}`} data={dailySalesData} dataKey='sales' />		
				<TrendChart
					title='Daily revenue'
					subtitle={`Revenue per day, ${rangeLabel}`}
					data={dailySalesData}
					dataKey='revenue'
					//formatValue={(value) => `$${Number(value).toLocaleString()}`}
					formatValue={(value) => formatPrice(Number(value))}
				/>
			</div>

			<details className='card p-5 text-sm'>
				<summary className='cursor-pointer font-medium text-gray-700'>View daily data as a table</summary>
				<table className='mt-4 min-w-full text-left'>
					<thead className='text-xs uppercase tracking-wider text-gray-500'>
						<tr>
							<th className='py-2 pr-4 font-semibold'>Date</th>
							<th className='py-2 pr-4 text-right font-semibold'>Sales</th>
							<th className='py-2 text-right font-semibold'>Revenue</th>
						</tr>
					</thead>
					<tbody className='divide-y divide-gray-100 tabular-nums text-gray-700'>
						{dailySalesData.map((day) => (
							// <tr key={day.name}>
							// 	<td className='py-2 pr-4'>{day.name}</td>
							// 	<td className='py-2 pr-4 text-right'>{day.sales.toLocaleString()}</td>
							// 	<td className='py-2 text-right'>${day.revenue.toLocaleString()}</td>
							// </tr>
							<tr key={day.date}>
								<td className='py-2 pr-4'>{formatDate(day.date)}</td>
								<td className='py-2 pr-4 text-right'>{day.sales.toLocaleString()}</td>
								<td className='py-2 text-right'>{formatPrice(day.revenue)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</details>
		</div>
	);
};
export default AnalyticsTab;

const AnalyticsCard = ({ title, value, icon: Icon }) => (
	<div className='card flex items-center justify-between p-5'>
		<div>
			<p className='text-sm font-medium text-gray-600'>{title}</p>
			<p className='mt-1 text-2xl font-bold tabular-nums text-gray-900'>{value}</p>
		</div>
		<span className='flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600'>
			<Icon className='h-5 w-5' />
		</span>
	</div>
);

const TrendChart = ({ title, subtitle, data, dataKey, formatValue = (value) => Number(value).toLocaleString() }) => (
	<div className='card p-5'>
		<h3 className='font-semibold text-gray-900'>{title}</h3>
		<p className='text-sm text-gray-500'>{subtitle}</p>
		<div className='mt-4 h-64'>
			<ResponsiveContainer width='100%' height='100%'>
				<LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
					<CartesianGrid stroke='#f3f4f6' vertical={false} />
					<XAxis
						dataKey='date'
						tickFormatter={formatDate} //change
						tick={{ fill: "#6b7280", fontSize: 12 }}
						tickLine={false}
						axisLine={{ stroke: "#e5e7eb" }}
					/>
					<YAxis
						tick={{ fill: "#6b7280", fontSize: 12 }}
						tickLine={false}
						axisLine={false}
						width={80}
						tickFormatter={formatValue}
						allowDecimals={false}
					/>
					<Tooltip
						labelFormatter={formatDate} //change
						formatter={(value) => [formatValue(value), title.replace("Daily ", "")]}
						cursor={{ stroke: "#d1d5db", strokeDasharray: "4 4" }}
						contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 13 }}
					/>
					<Line
						type='monotone'
						dataKey={dataKey}
						stroke={CHART_COLOR}
						strokeWidth={2}
						dot={{ r: 4, fill: CHART_COLOR, stroke: "#fff", strokeWidth: 2 }}
						activeDot={{ r: 6, stroke: "#fff", strokeWidth: 2 }}
					/>
				</LineChart>
			</ResponsiveContainer>
		</div>
	</div>
);
