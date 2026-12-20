// Run a scheduled email job right now. From the project root:
//   node backend/runJob.js dailyStoreSummary
//   node backend/runJob.js stuckOrdersAlert
//   node backend/runJob.js vendorWeeklySummary
import mongoose from "mongoose";
import dotenv from "dotenv";
import { JOBS } from "./lib/jobs.js";

dotenv.config();

const name = process.argv[2];
if (!JOBS[name]) {
	console.log(`Pick one of: ${Object.keys(JOBS).join(", ")}`);
	process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI);
await JOBS[name]();
await mongoose.disconnect();
console.log(`${name} done`);
process.exit(0);