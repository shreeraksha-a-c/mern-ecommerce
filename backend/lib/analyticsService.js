// Client for the Python AI/Analytics service (the analytics-service/ folder).
// Env vars are read on every call because server.js runs dotenv.config() after imports load.

const DEFAULT_URL = "http://localhost:8000";

export class AnalyticsServiceError extends Error {
	constructor(message, status) {
		super(message);
		this.status = status; // HTTP status the Express route should send back
	}
}

export const callAnalytics = async (path, { timeoutMs = 8000 } = {}) => {
	const baseUrl = (process.env.ANALYTICS_SERVICE_URL || DEFAULT_URL).replace(/\/+$/, "");
	const headers = {};
	if (process.env.ANALYTICS_API_KEY) headers["X-API-Key"] = process.env.ANALYTICS_API_KEY;

	let response;
	try {
		response = await fetch(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
	} catch (error) {
		const reason = error.name === "TimeoutError" ? `did not answer within ${timeoutMs / 1000}s` : "is not reachable";
		throw new AnalyticsServiceError(`Analytics service at ${baseUrl} ${reason}`, 503);
	}

	if (!response.ok) {
		const body = await response.text();
		throw new AnalyticsServiceError(`Analytics service returned ${response.status}: ${body.slice(0, 200)}`, 502);
	}
	return response.json();
};