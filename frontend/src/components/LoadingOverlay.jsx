import { useEffect, useState } from "react";
import { Loader } from "lucide-react";
import { useLoadingStore } from "../stores/useLoadingStore";

const DELAY_MS = 400; // quick actions never show it

const LoadingOverlay = () => {
	const pending = useLoadingStore((s) => s.pending);
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		if (pending === 0) {
			setVisible(false);
			return;
		}
		const t = setTimeout(() => setVisible(true), DELAY_MS);
		return () => clearTimeout(t);
	}, [pending > 0]); // eslint-disable-line react-hooks/exhaustive-deps

	if (!visible) return null;

	return (
		<div className='fixed inset-0 z-[100] flex items-center justify-center bg-black/20 backdrop-blur-[1px]'>
			<div className='flex items-center gap-3 rounded-xl bg-white px-5 py-4 shadow-xl ring-1 ring-black/5'>
				<Loader className='h-5 w-5 animate-spin text-brand-600' />
				<span className='text-sm font-medium text-gray-700'>Please wait...</span>
			</div>
		</div>
	);
};

export default LoadingOverlay;