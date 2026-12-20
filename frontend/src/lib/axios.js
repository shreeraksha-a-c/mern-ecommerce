import axios from "axios";
import { useLoadingStore } from "../stores/useLoadingStore";

const axiosInstance = axios.create({
	baseURL: import.meta.env.MODE === "development" ? "http://localhost:5000/api" : "/api",
	withCredentials: true, // send cookies to the server
});

// show the global loader for changes (POST/PUT/PATCH/DELETE), or any request with showLoader: true.
// pass skipLoader: true to opt a request out.
const wantsLoader = (config) =>
	!config.skipLoader && (config.showLoader || (config.method || "get").toLowerCase() !== "get");

axiosInstance.interceptors.request.use((config) => {
	if (wantsLoader(config)) {
		config._loader = true;
		useLoadingStore.getState().start();
	}
	return config;
});

axiosInstance.interceptors.response.use(
	(response) => {
		if (response.config?._loader) useLoadingStore.getState().stop();
		return response;
	},
	(error) => {
		if (error.config?._loader) useLoadingStore.getState().stop();
		return Promise.reject(error);
	}
);

export default axiosInstance;
