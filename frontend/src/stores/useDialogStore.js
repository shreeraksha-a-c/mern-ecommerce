import { create } from "zustand";

// App-styled replacements for window.confirm / window.prompt.
//   if (await confirmDialog({ title, message, confirmLabel, danger: true })) { ... }
//   const reason = await promptDialog({ title, message, placeholder, required: true }); // null if cancelled
export const useDialogStore = create((set) => ({
	dialog: null, // { type: "confirm" | "prompt", ...options, resolve }
	open: (dialog) => set({ dialog }),
	close: () => set({ dialog: null }),
}));

const openDialog = (type, options) =>
	new Promise((resolve) => useDialogStore.getState().open({ type, ...options, resolve }));

export const confirmDialog = (options) => openDialog("confirm", options);
export const promptDialog = (options) => openDialog("prompt", options);