const TREND_ENGINE_URL = process.env.TREND_ENGINE_URL || "http://localhost:8000";

// rows from the Python trend engine, or null if it's offline / slow (callers then fall back)
export const getTrendRows = async () => {
	try {
		const res = await fetch(`${TREND_ENGINE_URL}/trends`, { signal: AbortSignal.timeout(3000) });
		if (!res.ok) throw new Error(`responded ${res.status}`);
		const data = await res.json();
		return data.products;
	} catch (error) {
		console.log("Trend engine unavailable, using fallback:", error.message);
		return null;
	}
};