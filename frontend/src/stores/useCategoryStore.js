import { create } from "zustand";
import axios from "../lib/axios";
import { toast } from "react-hot-toast";

export const useCategoryStore = create((set, get) => ({
	categories: [],
	loaded: false, // true once the first fetch finishes (success or fail)

	fetchCategories: async () => {
		try {
			const res = await axios.get("/categories");
			set({ categories: res.data || [], loaded: true });
		} catch (error) {
			set({ loaded: true });
			console.error("Error fetching categories:", error);
		}
	},

	createCategory: async ({ name, image, genders }) => {
		try {
			await axios.post("/categories", { name, image, genders });
			await get().fetchCategories();
			toast.success("Category created");
			return true;
		} catch (error) {
			toast.error(error.response?.data?.message || "Failed to create category");
			return false;
		}
	},

	renameCategory: async (id, name, genders) => {
		try {
			await axios.put(`/categories/${id}`, { name, genders });
			await get().fetchCategories();
			toast.success("Category updated");
			return true;
		} catch (error) {
			toast.error(error.response?.data?.message || "Failed to update category");
			return false;
		}
	},

	deleteCategory: async (id) => {
		try {
			await axios.delete(`/categories/${id}`);
			await get().fetchCategories();
			toast.success("Category deleted");
		} catch (error) {
			toast.error(error.response?.data?.message || "Failed to delete category");
		}
	},
}));