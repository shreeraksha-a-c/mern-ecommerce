//import { useEffect, useState, useMemo } from "react";
import { Fragment, useEffect, useState, useMemo } from "react";
import { useOrderStore } from "../stores/useOrderStore";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import {
	PackageCheck,
	RotateCcw,
	Calendar,
	Search,
	CheckCircle,
	Clock,
	Truck,
	XCircle,
	ChevronDown,
	ChevronRight,
	X,
	Info,
} from "lucide-react";
import LoadingSpinner from "./LoadingSpinner";
import { confirmDialog, promptDialog } from "../stores/useDialogStore";
import OrderItemsTable from "./OrderItemsTable";

import { RETURN_REASONS } from "./ReturnRequestModal";

const statuses = ["all", "returns", "processing", "shipped", "delivered", "cancelled", "refunded"];

const OrdersTab = () => {
	const { allOrders, fetchAllOrders, updateOrderStatus, refundOrder, decideReturn, loading } = useOrderStore();	
	const { formatPrice, formatDate } = useCurrencyStore();
	const [statusFilter, setStatusFilter] = useState("all");
	const [searchQuery, setSearchQuery] = useState("");

	const [expandedId, setExpandedId] = useState(null);
	const [viewReturn, setViewReturn] = useState(null); // order whose return request is open in the popup

	useEffect(() => {
		fetchAllOrders();
	}, [fetchAllOrders]);

	const filteredOrders = useMemo(() => {
		return allOrders.filter((order) => {
			if (statusFilter === "returns") {
				if (order.returnRequest?.status !== "requested") return false;
			} else if (statusFilter !== "all" && order.status !== statusFilter) return false;
			if (searchQuery.trim()) {
				const query = searchQuery.toLowerCase();
				const matchId = order._id.toLowerCase().includes(query);
				const matchCustomer =
					order.user?.name?.toLowerCase().includes(query) ||
					order.user?.email?.toLowerCase().includes(query);
				return matchId || matchCustomer;
			}
			return true;
		});
	}, [allOrders, statusFilter, searchQuery]);

	const handleStatusChange = (orderId, newStatus) => {
		updateOrderStatus(orderId, newStatus);
	};

	const handleRefund = async (orderId) => {
		const ok = await confirmDialog({
			title: "Refund this order?",
			message: "The customer will be refunded via Stripe and the items returned to stock.",
			confirmLabel: "Refund",
			danger: true,
		});
		if (ok) refundOrder(orderId);
	};

	const handleReturn = async (orderId, decision) => {
		if (decision === "approve") {
			const ok = await confirmDialog({
				title: "Approve this return?",
				message: "The customer will be refunded via Stripe and the items restocked.",
				confirmLabel: "Approve & refund",
			});
			if (ok) decideReturn(orderId, "approve");
		} else {
			const note = await promptDialog({
				title: "Decline this return?",
				message: "Tell the customer why. They'll see this in their email and on My Orders.",
				placeholder: "e.g. The item shows signs of use",
				confirmLabel: "Decline return",
				required: true,
				danger: true,
			});
			if (note) decideReturn(orderId, "reject", note);
		}
	};

	if (loading && allOrders.length === 0) {
		return <LoadingSpinner />;
	}

	return (
		<div className='card overflow-hidden'>
			<div className='flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 px-5 py-4'>
				<div>
					<h2 className='text-lg font-semibold text-gray-900'>Customer Orders</h2>
					<p className='text-xs text-gray-500'>
						Manage customer shipments, track statuses, and issue Stripe refunds.
					</p>
				</div>
				<span className='rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700'>
					{allOrders.length} total orders
				</span>
			</div>

			{/* Filters & Search */}
			<div className='flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/50 p-4'>
				<div className='flex gap-1 overflow-x-auto'>
					{statuses.map((s) => (
						<button
							key={s}
							onClick={() => setStatusFilter(s)}
							className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
								statusFilter === s
									? "bg-brand-600 text-white font-bold"
									: "text-gray-600 hover:bg-gray-200"
							}`}
						>
							{s}
						</button>
					))}
				</div>

				<div className='relative w-full sm:w-64'>
					<input
						type='text'
						placeholder='Search order # or customer...'
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className='input py-1.5 text-xs pl-8'
					/>
					<Search size={14} className='absolute left-2.5 top-2.5 text-gray-400' />
				</div>
			</div>

			{/* Orders Table */}
			<div className='overflow-x-auto'>
				<table className='min-w-full divide-y divide-gray-200 text-sm'>
					<thead className='bg-gray-50'>
						<tr>
							<th className='px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500'>
								Order ID & Date
							</th>
							<th className='px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500'>
								Customer
							</th>
							<th className='px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500'>
								Items
							</th>
							<th className='px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500'>
								Total
							</th>
							<th className='px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500'>
								Status
							</th>
							<th className='px-5 py-3 text-right text-xs font-semibold uppercase text-gray-500'>
								Actions
							</th>
						</tr>
					</thead>
					<tbody className='divide-y divide-gray-100 bg-white'>
						{filteredOrders.map((order) => (
							<Fragment key={order._id}>
							<tr className='hover:bg-gray-50/75'>
								<td className='px-5 py-4 whitespace-nowrap'>
									<button
										onClick={() => setExpandedId(expandedId === order._id ? null : order._id)}
										className='flex items-center gap-1 font-mono font-bold text-gray-900 text-xs hover:text-brand-700'
										title='Show items'
									>
										{expandedId === order._id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
										#{order._id.slice(-8).toUpperCase()}
									</button>
									<p className='text-xs text-gray-500 flex items-center gap-1 mt-0.5'>
										<Calendar size={12} />
										{formatDate(order.createdAt)}
									</p>
								</td>
								<td className='px-5 py-4 whitespace-nowrap'>
									<p className='font-medium text-gray-900'>{order.user?.name || "Customer"}</p>
									<p className='text-xs text-gray-500'>{order.user?.email || "No email"}</p>
								</td>
								<td className='px-5 py-4'>
									<div className='flex items-center -space-x-2'>
										{order.products?.slice(0, 3).map((line, idx) => (
											<img
												key={idx}
												src={line.product?.image || "/placeholder.jpg"}
												alt={line.product?.name}
												title={`${line.product?.name} (x${line.quantity})`}
												className='h-8 w-8 rounded-full border-2 border-white object-cover'
											/>
										))}
										{order.products?.length > 3 && (
											<span className='flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-gray-700'>
												+{order.products.length - 3}
											</span>
										)}
									</div>
								</td>
								<td className='px-5 py-4 whitespace-nowrap font-bold text-gray-900'>
									{formatPrice(order.totalAmount)}
								</td>
								<td className='px-5 py-4 whitespace-nowrap'>
									{order.status === "refunded" || order.status === "cancelled" ? (
										<span
											className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
												order.status === "refunded" ? "bg-purple-100 text-purple-800" : "bg-red-100 text-red-800"
											}`}
										>
											{order.status === "refunded" ? "Refunded" : "Cancelled"}
										</span>
									) : (
										<select
											value={order.status}
											onChange={(e) => handleStatusChange(order._id, e.target.value)}
											className='rounded-md border border-gray-300 py-1 px-2 text-xs font-medium focus:ring-brand-500'
										>
											<option value='processing'>Processing</option>
											<option value='shipped'>Shipped</option>
											<option value='delivered'>Delivered</option>
											<option value='cancelled'>Cancelled</option>
										</select>
									)}
								</td>
								<td className='px-5 py-4 text-right'>
									{order.returnRequest?.status === "requested" ? (
										<div className='flex flex-col items-end gap-1'>
											<button
												onClick={() => setViewReturn(order)}
												className='inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 hover:bg-amber-100'
											>
												<Info size={12} />
												Return requested
											</button>
											<div className='flex gap-1'>
												<button
													onClick={() => handleReturn(order._id, "approve")}
													className='rounded border border-emerald-200 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50'
												>
													Approve
												</button>
												<button
													onClick={() => handleReturn(order._id, "reject")}
													className='rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50'
												>
													Decline
												</button>
											</div>
										</div>
									) : (
										order.status !== "refunded" &&
										order.status !== "cancelled" && (
											<button
												onClick={() => handleRefund(order._id)}
												className='inline-flex items-center gap-1 rounded border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-purple-50 hover:text-purple-700 transition'
												title='Refund via Stripe and restock'
											>
												<RotateCcw size={12} />
												Refund
											</button>
										)
									)}
								</td>
							</tr>
							{expandedId === order._id && (
								<tr>
									<td colSpan={6} className='bg-gray-50/60 p-3'>
										<OrderItemsTable orders={[order]} />
									</td>
								</tr>
							)}
							</Fragment>
						))}
					</tbody>
				</table>
			</div>

			{filteredOrders.length === 0 && (
				<div className='p-10 text-center text-sm text-gray-500'>
					No orders match your filter criteria.
				</div>
			)}

			{viewReturn && (
				<div
					className='fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4'
					onClick={() => setViewReturn(null)}
				>
					<div className='card w-full max-w-sm p-5' onClick={(e) => e.stopPropagation()}>
						<div className='flex items-start justify-between gap-3'>
							<div>
								<h3 className='text-base font-semibold text-gray-900'>Return request</h3>
								<p className='text-xs text-gray-500'>Order #{viewReturn._id.slice(-8).toUpperCase()}</p>
							</div>
							<button
								onClick={() => setViewReturn(null)}
								className='text-gray-400 hover:text-gray-600'
								aria-label='Close'
							>
								<X size={18} />
							</button>
						</div>

						<dl className='mt-4 space-y-3 text-sm'>
							<div>
								<dt className='text-xs font-medium text-gray-500'>Customer</dt>
								<dd className='text-gray-900'>
									{viewReturn.user?.name} ({viewReturn.user?.email})
								</dd>
							</div>
							<div>
								<dt className='text-xs font-medium text-gray-500'>Reason</dt>
								<dd className='text-gray-900'>
									{RETURN_REASONS.find((r) => r.id === viewReturn.returnRequest?.reason)?.label}
								</dd>
							</div>
							<div>
								<dt className='text-xs font-medium text-gray-500'>Details</dt>
								<dd className='whitespace-pre-line text-gray-900'>
									{viewReturn.returnRequest?.details || <span className='text-gray-400'>None given</span>}
								</dd>
							</div>
							<div>
								<dt className='text-xs font-medium text-gray-500'>Requested on</dt>
								<dd className='text-gray-900'>{formatDate(viewReturn.returnRequest?.requestedAt)}</dd>
							</div>
						</dl>

						<div className='mt-5 flex justify-end gap-2'>
							<button
								onClick={() => {
									const id = viewReturn._id;
									setViewReturn(null);
									handleReturn(id, "reject");
								}}
								className='rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50'
							>
								Decline
							</button>
							<button
								onClick={() => {
									const id = viewReturn._id;
									setViewReturn(null);
									handleReturn(id, "approve");
								}}
								className='rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100'
							>
								Approve
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
};

export default OrdersTab;
