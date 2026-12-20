export const STATUS_STYLES = {
	open: "bg-amber-100 text-amber-800",
	answered: "bg-emerald-100 text-emerald-800",
	closed: "bg-gray-100 text-gray-600",
};

export const StatusPill = ({ status }) => (
	<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[status]}`}>{status}</span>
);

// chat-style thread; the viewer's own messages sit on the right
const TicketThread = ({ messages, viewer }) => (
	<div className='space-y-3'>
		{messages.map((m) => {
			const mine = m.from === viewer;
			const who = mine ? "You" : m.from === "admin" ? "Wardrobe Support" : "Customer";
			return (
				<div key={m._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
					<div
						className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${
							mine ? "bg-brand-600 text-white" : "bg-gray-100 text-gray-900"
						}`}
					>
						<p className={`mb-1 text-[11px] font-semibold ${mine ? "text-white/80" : "text-gray-500"}`}>
							{who} · {new Date(m.createdAt).toLocaleString()}
						</p>
						<p className='whitespace-pre-line break-words'>{m.text}</p>
					</div>
				</div>
			);
		})}
	</div>
);

export default TicketThread;