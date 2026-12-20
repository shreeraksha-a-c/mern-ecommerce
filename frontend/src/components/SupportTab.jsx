import { useCallback, useEffect, useState } from "react";
import { Loader, Send } from "lucide-react";
import toast from "react-hot-toast";
import axios from "../lib/axios";
import TicketThread, { StatusPill } from "./TicketThread";

const FILTERS = [
	{ id: "open", label: "Open" },
	{ id: "answered", label: "Answered" },
	{ id: "closed", label: "Closed" },
	{ id: "", label: "All" },
];
const TOPIC_LABELS = { order: "Order issue", payment: "Payment", return: "Return", account: "Account", other: "Other" };
const shortId = (id) => String(id).slice(-8).toUpperCase();

const SupportTab = () => {
	const [filter, setFilter] = useState("open");
	const [tickets, setTickets] = useState([]);
	const [openCount, setOpenCount] = useState(0);
	const [selected, setSelected] = useState(null);
	const [reply, setReply] = useState("");
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);

	const load = useCallback(async (status) => {
		setLoading(true);
		try {
			const res = await axios.get("/support", { params: { status: status || undefined } });
			setTickets(res.data.tickets);
			setOpenCount(res.data.openCount);
		} catch {
			toast.error("Could not load tickets");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		load(filter);
	}, [filter, load]);

	// after a reply / close: show the updated ticket and refresh the list + count
	const afterChange = (ticket) => {
		setSelected(ticket);
		setReply("");
		load(filter);
	};

	const sendReply = async () => {
		if (!reply.trim()) return;
		setBusy(true);
		try {
			const res = await axios.post(`/support/${selected._id}/admin-reply`, { message: reply });
			toast.success("Reply sent - the customer has been emailed");
			afterChange(res.data);
		} catch (error) {
			toast.error(error.response?.data?.message || "Could not send reply");
		} finally {
			setBusy(false);
		}
	};

	const setStatus = async (status) => {
		setBusy(true);
		try {
			const res = await axios.patch(`/support/${selected._id}/status`, { status });
			afterChange(res.data);
		} catch (error) {
			toast.error(error.response?.data?.message || "Could not update ticket");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className='space-y-4'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<h2 className='text-lg font-semibold text-gray-900'>
					Support tickets <span className='text-sm font-normal text-gray-500'>({openCount} open)</span>
				</h2>
				<div className='flex gap-1 rounded-lg bg-gray-100 p-1'>
					{FILTERS.map((f) => (
						<button
							key={f.id}
							onClick={() => setFilter(f.id)}
							className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
								filter === f.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
							}`}
						>
							{f.label}
						</button>
					))}
				</div>
			</div>

			<div className='grid gap-4 lg:grid-cols-[300px_1fr]'>
				{/* List */}
				<div className='card max-h-[70vh] overflow-y-auto'>
					{loading && tickets.length === 0 ? (
						<div className='flex justify-center py-10'>
							<Loader className='h-5 w-5 animate-spin text-gray-400' />
						</div>
					) : tickets.length === 0 ? (
						<p className='p-6 text-center text-sm text-gray-500'>No tickets here.</p>
					) : (
						<ul className='divide-y divide-gray-100'>
							{tickets.map((t) => (
								<li key={t._id}>
									<button
										onClick={() => {
											setSelected(t);
											setReply("");
										}}
										className={`w-full px-4 py-3 text-left hover:bg-gray-50 ${selected?._id === t._id ? "bg-gray-50" : ""}`}
									>
										<div className='flex items-center justify-between gap-2'>
											<p className='truncate text-sm font-medium text-gray-900'>{t.subject}</p>
											<StatusPill status={t.status} />
										</div>
										<p className='mt-0.5 truncate text-xs text-gray-500'>
											#{t.ticketNo} · {t.user?.name || "Deleted user"} · {new Date(t.updatedAt).toLocaleDateString()}
										</p>
									</button>
								</li>
							))}
						</ul>
					)}
				</div>

				{/* Detail */}
				<div className='card p-5'>
					{!selected ? (
						<p className='py-10 text-center text-sm text-gray-500'>Select a ticket to read and reply.</p>
					) : (
						<>
							<div className='flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4'>
								<div>
									<h3 className='font-semibold text-gray-900'>{selected.subject}</h3>
									<p className='mt-1 text-xs text-gray-500'>
										#{selected.ticketNo} · {TOPIC_LABELS[selected.topic]}
										{selected.order && ` · Order #${shortId(selected.order)}`}
									</p>
									<p className='text-xs text-gray-500'>
										{selected.user ? `${selected.user.name} (${selected.user.email}) · ${selected.user.role}` : "Deleted user"}
									</p>
								</div>
								<div className='flex items-center gap-2'>
									<StatusPill status={selected.status} />
									{selected.status === "closed" ? (
										<button
											onClick={() => setStatus("open")}
											disabled={busy}
											className='rounded border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50'
										>
											Reopen
										</button>
									) : (
										<button
											onClick={() => setStatus("closed")}
											disabled={busy}
											className='rounded border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50'
										>
											Close ticket
										</button>
									)}
								</div>
							</div>

							<div className='max-h-[45vh] overflow-y-auto py-4'>
								<TicketThread messages={selected.messages} viewer='admin' />
							</div>

							{selected.status !== "closed" && (
								<div className='flex gap-2 border-t border-gray-100 pt-4'>
									<textarea
										rows={3}
										value={reply}
										onChange={(e) => setReply(e.target.value)}
										className='input flex-1'
										placeholder='Write a reply - the customer will get it by email...'
									/>
									<button
										onClick={sendReply}
										disabled={busy || !reply.trim()}
										className='btn-primary self-end px-4 py-2'
									>
										{busy ? <Loader className='h-4 w-4 animate-spin' /> : <Send size={16} />}
										Send
									</button>
								</div>
							)}
						</>
					)}
				</div>
			</div>
		</div>
	);
};

export default SupportTab;