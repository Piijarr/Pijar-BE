import "dotenv/config";
import { database } from "./database.js";
import { firebaseVerifier } from "./auth.js";
import { createApi } from "./server.js";
import { z } from "zod";
const env = z
  .object({
    DATABASE_URL: z.string().url(),
    FIREBASE_PROJECT_ID: z.string().min(1),
    PORT: z.coerce.number().int().positive().default(3000),
  })
  .parse(process.env);
const db = database(env.DATABASE_URL);
const { server, io, bookings } = createApi(
  db,
  firebaseVerifier(env.FIREBASE_PROJECT_ID),
);
await db.$connect();
const sweep = setInterval(
  () => bookings.expire().catch(() => console.error("Expiry sweep failed")),
  10000,
);
server.listen(env.PORT, "0.0.0.0", () => console.log("Pijar API ready"));
function stop() {
  clearInterval(sweep);
  io.close(() => {
    void db.$disconnect();
  });
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
