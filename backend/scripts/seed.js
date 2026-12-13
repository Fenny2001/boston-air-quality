// Optional: create tables + seed demo user against Neon (DATABASE_URL required).
// The API also does this automatically on boot.
import "dotenv/config";
import { ensureTables } from "../src/db.js";
import { seedDemoUser } from "../src/auth.js";

const r = await ensureTables();
console.log("Tables:", JSON.stringify(r));
await seedDemoUser();
console.log("Done. Demo login: demo@bostonair.app / demo1234");
process.exit(0);
