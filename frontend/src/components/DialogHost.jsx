import { useEffect, useRef, useState } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useDialogStore } from "../stores/useDialogStore";

// Renders whatever confirmDialog / promptDialog asked for. Mount once in App.jsx.
const DialogHost = () => {
	const { dialog, close } = useDialogStore();
	const [value, setValue] = useState("");
	const inputRef = useRef(null);

	useEffect(() => {
		if (!dialog) return;
		setValue(dialog.defaultValue || "");
		setTimeout(() => inputRef.current?.focus(), 0);

		const onKey = (e) => {
			if (e.key === "Escape") finish(dialog.type === "prompt" ? null : false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [dialog]);

	if (!dialog) return null;

	const isPrompt = dialog.type === "prompt";
	const danger = !!dialog.danger;
	const canConfirm = !isPrompt || !dialog.required || value.trim().length > 0;

	function finish(result) {
		dialog.resolve(result);
		close();
	}

	const handleSubmit = (e) => {
		e.preventDefault();
		if (!canConfirm) return;
		finish(isPrompt ? value.trim() : true);
	};

	const Icon = danger ? AlertTriangle : HelpCircle;

	return (
		<div
			className='fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4'
			onClick={() => finish(isPrompt ? null : false)}
		>
			<form
				onSubmit={handleSubmit}
				onClick={(e) => e.stopPropagation()}
				className='card w-full max-w-md p-6 shadow-xl'
				role='dialog'
				aria-modal='true'
			>
				<div className='flex gap-4'>
					<div
						className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
							danger ? "bg-red-100 text-red-600" : "bg-brand-50 text-brand-600"
						}`}
					>
						<Icon size={20} />
					</div>
					<div className='min-w-0 flex-1'>
						<h3 className='text-base font-semibold text-gray-900'>{dialog.title || "Are you sure?"}</h3>
						{dialog.message && <p className='mt-1 text-sm text-gray-600'>{dialog.message}</p>}
						{isPrompt && (
							<textarea
								ref={inputRef}
								rows={3}
								value={value}
								onChange={(e) => setValue(e.target.value)}
								placeholder={dialog.placeholder || ""}
								className='input mt-3'
							/>
						)}
					</div>
				</div>

				<div className='mt-6 flex justify-end gap-2'>
					<button
						type='button'
						onClick={() => finish(isPrompt ? null : false)}
						className='rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50'
					>
						{dialog.cancelLabel || "Cancel"}
					</button>
					<button
						type='submit'
						disabled={!canConfirm}
						className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
							danger ? "bg-red-600 hover:bg-red-700" : "bg-brand-600 hover:bg-brand-700"
						}`}
					>
						{dialog.confirmLabel || "Confirm"}
					</button>
				</div>
			</form>
		</div>
	);
};

export default DialogHost;