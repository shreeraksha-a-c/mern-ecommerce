import { useState } from "react";
import { Loader, X } from "lucide-react";

export const RETURN_REASONS = [
	{ id: "damaged", label: "Item arrived damaged" },
	{ id: "wrong_item", label: "Received the wrong item" },
	{ id: "size_fit", label: "Size or fit isn't right" },
	{ id: "not_as_described", label: "Not as described" },
	{ id: "changed_mind", label: "Changed my mind" },
	{ id: "other", label: "Other" },
];

// asks for a reason + optional details; onSubmit({ reason, details }) returns true when it worked
const ReturnRequestModal = ({ order, onClose, onSubmit }) => {
	const [reason, setReason] = useState("");
	const [details, setDetails] = useState("");
	const [sending, setSending] = useState(false);

	const handleSubmit = async (e) => {
		e.preventDefault();
		setSending(true);
		const ok = await onSubmit({ reason, details });
		setSending(false);
		if (ok) onClose();
	};

	return (
		<div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
			<form onSubmit={handleSubmit} className='card w-full max-w-md space-y-4 p-6'>
				<div className='flex items-center justify-between'>
					<h3 className='text-lg font-semibold text-gray-900'>Return order</h3>
					<button type='button' onClick={onClose} className='text-gray-400 hover:text-gray-600' aria-label='Close'>
						<X size={18} />
					</button>
				</div>
				<p className='text-sm text-gray-600'>
					Order #{String(order._id).slice(-8).toUpperCase()}. If we approve your return, you'll get a full refund.
				</p>
				<div>
					<label htmlFor='returnReason' className='label'>
						Reason
					</label>
					<select id='returnReason' required value={reason} onChange={(e) => setReason(e.target.value)} className='input'>
						<option value=''>Select a reason</option>
						{RETURN_REASONS.map((r) => (
							<option key={r.id} value={r.id}>
								{r.label}
							</option>
						))}
					</select>
				</div>
				<div>
					<label htmlFor='returnDetails' className='label'>
						Details <span className='font-normal text-gray-500'>(optional)</span>
					</label>
					<textarea
						id='returnDetails'
						rows={3}
						maxLength={1000}
						value={details}
						onChange={(e) => setDetails(e.target.value)}
						className='input'
						placeholder='Tell us a bit more...'
					/>
				</div>
				<div className='flex justify-end gap-2'>
					<button type='button' onClick={onClose} className='btn-secondary'>
						Cancel
					</button>
					<button type='submit' disabled={sending || !reason} className='btn-primary'>
						{sending && <Loader className='h-4 w-4 animate-spin' />}
						Request return
					</button>
				</div>
			</form>
		</div>
	);
};

export default ReturnRequestModal;