import { useCallback, useEffect, useState } from "react";
import { ChevronDown, LifeBuoy, Loader, Send } from "lucide-react";
import toast from "react-hot-toast";
import axios from "../lib/axios";
import { useOrderStore } from "../stores/useOrderStore";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import TicketThread, { StatusPill } from "../components/TicketThread";

const TOPICS = [
	{ id: "order", label: "Order issue" },
	{ id: "payment", label: "Payment" },
	{ id: "return", label: "Return" },
	{ id: "account", label: "Account" },
	{ id: "other", label: "Other" },
];
const emptyForm = { topic: "order", orderId: "", subject: "", message: "" };
const shortId = (id) => String(id).slice(-8).toUpperCase();

const SupportPage = () => {
	const { orders, fetchMyOrders } = useOrderStore();
	const { formatPrice } = useCurrencyStore();

	const [form, setForm] = useState(emptyForm);
	const [sending, setSending] = useState(false);
	const [tickets, setTickets] = useState([]);
	const [openId, setOpenId] = useState(null);
	const [reply, setReply] = useState("");
	const [replying, setReplying] = useState(false);

	const loadTickets = useCallback(async () => {
		try {
			const res = await axios.get("/support/my");
			setTickets(res.data);
		} catch {
			toast.error("Could not load your tickets");
		}
	}, []);

	useEffect(() => {
		fetchMyOrders();
		loadTickets();
	}, [fetchMyOrders, loadTickets]);

	const handleSubmit = async (e) => {
		e.preventDefault();
		setSending(true);
		try {
			const res = await axios.post("/support", { ...form, orderId: form.orderId || undefined });
			toast.success(`Ticket #${res.data.ticketNo} created - we'll email you when we reply`);
			setForm(emptyForm);
			setTickets((t) => [res.data, ...t]);
			setOpenId(res.data._id);
		} catch (error) {
			toast.error(error.response?.data?.message || "Could not send your message");
		} finally {
			setSending(false);
		}
	};

	const sendReply = async (ticketId) => {
		if (!reply.trim()) return;
		setReplying(true);
		try {
			const res = await axios.post(`/support/${ticketId}/reply`, { message: reply });
			setTickets((list) => list.map((t) => (t._id === ticketId ? res.data : t)));
			setReply("");
		} catch (error) {
			toast.error(error.response?.data?.message || "Could not send your reply");
		} finally {
			setReplying(false);
		}
	};

	return (
		<div className='mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8'>
			<div className='flex items-center gap-2'>
				<LifeBuoy className='text-brand-600' />
				<h1 className='text-2xl font-medium text-gray-900 sm:text-3xl'>Help & Support</h1>
			</div>
			<p className='mt-1 text-sm text-gray-600'>Questions about an order, a payment or your account? Send us a message.</p>

			{/* New ticket */}
			<form onSubmit={handleSubmit} className='card mt-6 space-y-4 p-5'>
				<h2 className='text-lg font-semibold text-gray-900'>Contact us</h2>
				<div className='grid gap-4 sm:grid-cols-2'>
					<div>
						<label htmlFor='topic' className='label'>
							Topic
						</label>
						<select
							id='topic'
							value={form.topic}
							onChange={(e) => setForm({ ...form, topic: e.target.value })}
							className='input'
						>
							{TOPICS.map((t) => (
								<option key={t.id} value={t.id}>
									{t.label}
								</option>
							))}
						</select>
					</div>
					<div>
						<label htmlFor='orderId' className='label'>
							Order <span className='font-normal text-gray-500'>(optional)</span>
						</label>
						<select
							id='orderId'
							value={form.orderId}
							onChange={(e) => setForm({ ...form, orderId: e.target.value })}
							className='input'
						>
							<option value=''>Not about a specific order</option>
							{orders.map((o) => (
								<option key={o._id} value={o._id}>
									#{shortId(o._id)} · {new Date(o.createdAt).toLocaleDateString()} · {formatPrice(o.totalAmount)}
								</option>
							))}
						</select>
					</div>
				</div>
				<div>
					<label htmlFor='subject' className='label'>
						Subject
					</label>
					<input
						id='subject'
						required
						maxLength={150}
						value={form.subject}
						onChange={(e) => setForm({ ...form, subject: e.target.value })}
						className='input'
						placeholder='e.g. My order arrived damaged'
					/>
				</div>
				<div>
					<label htmlFor='message' className='label'>
						Message
					</label>
					<textarea
						id='message'
						required
						rows={4}
						maxLength={4000}
						value={form.message}
						onChange={(e) => setForm({ ...form, message: e.target.value })}
						className='input'
						placeholder='Tell us what happened...'
					/>
				</div>
				<button type='submit' disabled={sending} className='btn-primary px-5 py-2.5'>
					{sending ? <Loader className='h-4 w-4 animate-spin' /> : <Send size={16} />}
					Send message
				</button>
			</form>

			{/* My tickets */}
			<h2 className='mt-10 text-lg font-semibold text-gray-900'>Your tickets</h2>
			{tickets.length === 0 ? (
				<p className='mt-3 text-sm text-gray-500'>You haven't contacted us yet.</p>
			) : (
				<ul className='mt-3 space-y-3'>
					{tickets.map((t) => {
						const isOpen = openId === t._id;
						return (
							<li key={t._id} className='card overflow-hidden'>
								<button
									type='button'
									onClick={() => {
										setOpenId(isOpen ? null : t._id);
										setReply("");
									}}
									className='flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-gray-50'
								>
									<div className='min-w-0 flex-1'>
										<p className='truncate font-medium text-gray-900'>{t.subject}</p>
										<p className='text-xs text-gray-500'>
											#{t.ticketNo}
											{t.order && ` · Order #${shortId(t.order)}`} · updated {new Date(t.updatedAt).toLocaleDateString()}
										</p>
									</div>
									<StatusPill status={t.status} />
									<ChevronDown size={16} className={`text-gray-400 transition ${isOpen ? "rotate-180" : ""}`} />
								</button>

								{isOpen && (
									<div className='border-t border-gray-100 px-5 py-4'>
										<TicketThread messages={t.messages} viewer='customer' />
										{t.status === "closed" ? (
											<p className='mt-4 text-sm text-gray-500'>
												This ticket is closed. Need more help? Send us a new message above.
											</p>
										) : (
											<div className='mt-4 flex gap-2'>
												<textarea
													rows={2}
													value={reply}
													onChange={(e) => setReply(e.target.value)}
													className='input flex-1'
													placeholder='Write a reply...'
												/>
												<button
													type='button'
													onClick={() => sendReply(t._id)}
													disabled={replying || !reply.trim()}
													className='btn-primary self-end px-4 py-2'
												>
													{replying ? <Loader className='h-4 w-4 animate-spin' /> : <Send size={16} />}
													Reply
												</button>
											</div>
										)}
									</div>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
};

export default SupportPage;