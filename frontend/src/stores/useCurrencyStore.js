import { create } from "zustand";

export const CURRENCIES = {
	INR: { code: "INR", symbol: "₹", name: "INR (₹)", rate: 1 },
	USD: { code: "USD", symbol: "$", name: "USD ($)", rate: 0.012 },
	EUR: { code: "EUR", symbol: "€", name: "EUR (€)", rate: 0.011 },
	GBP: { code: "GBP", symbol: "£", name: "GBP (£)", rate: 0.0095 },
	AED: { code: "AED", symbol: "AED ", name: "AED", rate: 0.044 },
};

// country -> currency + time zone (countries with several zones use their main one)
export const COUNTRIES = {
	IN: { code: "IN", name: "India", currency: "INR", timeZone: "Asia/Kolkata" },
	US: { code: "US", name: "United States", currency: "USD", timeZone: "America/New_York" },
	GB: { code: "GB", name: "United Kingdom", currency: "GBP", timeZone: "Europe/London" },
	DE: { code: "DE", name: "Germany", currency: "EUR", timeZone: "Europe/Berlin" },
	FR: { code: "FR", name: "France", currency: "EUR", timeZone: "Europe/Paris" },
	AE: { code: "AE", name: "UAE", currency: "AED", timeZone: "Asia/Dubai" },
};

const getInitialCountry = () => {
	const saved = localStorage.getItem("selected_country");
	if (saved && COUNTRIES[saved]) return saved;
	// first visit: guess from the browser's time zone, else India
	const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const match = Object.values(COUNTRIES).find((c) => c.timeZone === browserTz);
	return match ? match.code : "IN";
};

const initial = COUNTRIES[getInitialCountry()];

export const useCurrencyStore = create((set, get) => ({
	country: initial.code,
	currentCurrency: initial.currency,
	timeZone: initial.timeZone,

	setCountry: (code) => {
		const c = COUNTRIES[code];
		if (!c) return;
		localStorage.setItem("selected_country", code);
		set({ country: c.code, currentCurrency: c.currency, timeZone: c.timeZone });
	},

	formatPrice: (amount) => {
		const num = Number(amount) || 0;
		const { currentCurrency } = get();
		const curr = CURRENCIES[currentCurrency] || CURRENCIES.INR;
		const converted = num * curr.rate;

		if (curr.code === "INR") {
			return `₹${Math.round(converted).toLocaleString("en-IN")}`;
		}
		return `${curr.symbol}${converted.toFixed(2)}`;
	},

	// dates shown in the selected country's time zone
	formatDate: (value, options = { year: "numeric", month: "short", day: "numeric" }) =>
		new Date(value).toLocaleDateString(undefined, { ...options, timeZone: get().timeZone }),
}));