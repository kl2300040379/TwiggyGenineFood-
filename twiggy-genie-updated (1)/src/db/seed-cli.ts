import { initDatabase } from "./database.js";

const db = initDatabase();
const rCount = (db.prepare("SELECT COUNT(*) as c FROM restaurants").get() as { c: number }).c;
const dCount = (db.prepare("SELECT COUNT(*) as c FROM dishes").get() as { c: number }).c;
console.log(`Seeded Twiggy DB: ${rCount} restaurants, ${dCount} dishes.`);
