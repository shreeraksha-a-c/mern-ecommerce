import { create } from "zustand";

// counts requests in flight that should show the "Please wait..." popup
export const useLoadingStore = create((set) => ({
	pending: 0,
	start: () => set((s) => ({ pending: s.pending + 1 })),
	stop: () => set((s) => ({ pending: Math.max(0, s.pending - 1) })),
}));