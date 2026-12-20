import { Fragment, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useUserAdminStore } from "../stores/useUserAdminStore";
import { useOrderStore } from "../stores/useOrderStore";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import OrderItemsTable from "./OrderItemsTable";
import LoadingSpinner from "./LoadingSpinner";
import { confirmDialog, promptDialog } from "../stores/useDialogStore";

const UsersTab = () => {
	const { users, fetchUsers, setSellerStatus, loading } = useUserAdminStore();
	const { fetchOrdersByUser } = useOrderStore();
	const { formatPrice } = useCurrencyStore();

	const [search, setSearch] = useState("");
	const [expandedId, setExpandedId] = useState(null);
	const [ordersByUser, setOrdersByUser] = useState({});
	const [loadingUserId, setLoadingUserId] = useState(null);
	const [roleFilter, setRoleFilter] = useState("all");

	useEffect(() => {
		fetchUsers();
	}, [fetchUsers]);

	const filteredUsers = useMemo(() => {
		const q = search.trim().toLowerCase();
		return users.filter((u) => {
			if (roleFilter !== "all" && u.role !== roleFilter) return false;
			if (!q) return true;
			return u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q);
		});
	}, [users, search, roleFilter]);

	const roleCounts = useMemo(
		() => ({
			all: users.length,
			customer: users.filter((u) => u.role === "customer").length,
			vendor: users.filter((u) => u.role === "vendor").length,
		}),
		[users]
	);

	const toggleRow = async (userId) => {
		if (expandedId === userId) {
			setExpandedId(null);
			return;
		}
		setExpandedId(userId);
		if (ordersByUser[userId]) return; // already loaded
		setLoadingUserId(userId);
		const orders = await fetchOrdersByUser(userId);
		setOrdersByUser((prev) => ({ ...prev, [userId]: orders }));
		setLoadingUserId(null);
	};

	const handleSellerStatus = async (u) => {
		if (u.sellerStatus === "suspended") {
			const ok = await confirmDialog({
				title: `Reactivate ${u.name}?`,
				message: "They'll be able to use the Vendor Portal again, and we'll email them.",
				confirmLabel: "Reactivate",
			});
			if (ok) setSellerStatus(u._id, "active");
		} else {
			const reason = await promptDialog({
				title: `Suspend ${u.name}?`,
				message: "They won't be able to add or edit products or update orders. They'll see this reason in an email.",
				placeholder: "e.g. Repeated late shipments",
				confirmLabel: "Suspend seller",
				required: true,
				danger: true,
			});
			if (reason) setSellerStatus(u._id, "suspended", reason);
		}
	};

	if (loading && users.length === 0) return <LoadingSpinner />;

	const th = "px-5 py-3 text-left text-xs font-semibold uppercase text-gray-500";

	return (
		<div className='card overflow-hidden'>
			<div className='flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 px-5 py-4'>
				<div>
					<h2 className='text-lg font-semibold text-gray-900'>Users</h2>
					<p className='text-xs text-gray-500'>Click a user to see everything they have purchased.</p>
				</div>
				<div className='flex w-full flex-wrap items-center gap-3 sm:w-auto'>
					<div className='flex gap-1 rounded-lg bg-gray-100 p-1'>
						{[
							{ id: "all", label: "All" },
							{ id: "customer", label: "Customers" },
							{ id: "vendor", label: "Vendors" },
						].map((f) => (
							<button
								key={f.id}
								onClick={() => setRoleFilter(f.id)}
								className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
									roleFilter === f.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
								}`}
							>
								{f.label} <span className='text-gray-400'>({roleCounts[f.id]})</span>
							</button>
						))}
					</div>
					<div className='relative w-full sm:w-64'>
						<input
							type='text'
							placeholder='Search name or email...'
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							className='input py-1.5 pl-8 text-xs'
						/>
						<Search size={14} className='absolute left-2.5 top-2.5 text-gray-400' />
					</div>
				</div>
			</div>

			<div className='overflow-x-auto'>
				<table className='min-w-full divide-y divide-gray-200 text-sm'>
					<thead className='bg-gray-50'>
						<tr>
							<th className={th}>Name</th>
							<th className={th}>Email</th>
							<th className={th}>Role</th>
							<th className={th}>Joined</th>
							<th className={th}>Orders</th>
							<th className={th}>Total spent</th>
							<th className={th}>Seller</th>
						</tr>
					</thead>
					<tbody className='divide-y divide-gray-100 bg-white'>
						{filteredUsers.map((u) => {
							const isOpen = expandedId === u._id;
							return (
								<Fragment key={u._id}>
									<tr onClick={() => toggleRow(u._id)} className='cursor-pointer hover:bg-gray-50/75'>
										<td className='px-5 py-3 font-medium text-gray-900'>
											<span className='inline-flex items-center gap-2'>
												{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
												{u.name}
											</span>
										</td>
										<td className='max-w-[220px] truncate px-5 py-3 text-gray-600' title={u.email}>
											{u.email}
										</td>
										<td className='px-5 py-3 capitalize'>{u.role}</td>
										<td className='whitespace-nowrap px-5 py-3 text-gray-600'>
											{new Date(u.createdAt).toLocaleDateString()}
										</td>
										<td className='px-5 py-3'>{u.orderCount}</td>
										<td className='whitespace-nowrap px-5 py-3 font-semibold'>{formatPrice(u.totalSpent)}</td>
										<td className='px-5 py-3' onClick={(e) => e.stopPropagation()}>
											{u.role === "vendor" ? (
												<div className='flex flex-col items-start gap-1'>
													<span
														className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
															u.sellerStatus === "suspended" ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
														}`}
													>
														{u.sellerStatus === "suspended" ? "Suspended" : "Active"}
													</span>
													<button
														onClick={() => handleSellerStatus(u)}
														className='text-xs font-medium text-brand-600 hover:underline'
													>
														{u.sellerStatus === "suspended" ? "Reactivate" : "Suspend"}
													</button>
												</div>
											) : (
												<span className='text-xs text-gray-400'>-</span>
											)}
										</td>
									</tr>
									{isOpen && (
										<tr>
											<td colSpan={7} className='bg-gray-50/60 p-3'>
												{loadingUserId === u._id ? (
													<p className='px-2 py-3 text-sm text-gray-500'>Loading orders...</p>
												) : (
													<OrderItemsTable orders={ordersByUser[u._id] || []} />
												)}
											</td>
										</tr>
									)}
								</Fragment>
							);
						})}
					</tbody>
				</table>
			</div>

			{filteredUsers.length === 0 && (
				<div className='p-10 text-center text-sm text-gray-500'>No users match this filter.</div>			)}
		</div>
	);
};

export default UsersTab;