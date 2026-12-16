const AI_URL = process.env.TREND_ENGINE_URL || "http://localhost:8000";

let timer = null;
let running = false;
let runAgain = false;

const runMatching = async () => {
	if (running) {
		runAgain = true; // a change came in mid-run - run once more afterwards
		return;
	}
	running = true;
	try {
		const res = await fetch(`${AI_URL}/match/run`, { method: "POST", signal: AbortSignal.timeout(10 * 60 * 1000) });
		if (!res.ok) throw new Error(`responded ${res.status}`);
		const data = await res.json();
		console.log(`Matcher: ${data.groups.length} group(s) across ${data.products} products`);
	} catch (error) {
		console.log("Matcher run failed:", error.message);
	} finally {
		running = false;
		if (runAgain) {
			runAgain = false;
			scheduleMatching();
		}
	}
};

// call after a product is added, edited or deleted; waits 5s so several quick edits cause one run
export const scheduleMatching = () => {
	clearTimeout(timer);
	timer = setTimeout(runMatching, 5000);
};