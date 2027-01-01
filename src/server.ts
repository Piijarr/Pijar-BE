import { createServer } from "node:http";
import { createHash } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import cors from "cors";
import { Server } from "socket.io";
import { z } from "zod";
import { screenings, movies, cinemas, sofas, price, fee } from "./catalog.js";
import { Reservations, ApiError } from "./booking.js";
import type { Verify } from "./auth.js";
import type { Database } from "./database.js";

const id = z.string().uuid();
const showId = z.string().regex(/^[a-z0-9]+_[a-z]+_\d{4}-\d{2}-\d{2}_\d{4}$/);
const hold = z.strictObject({
  key: id,
  show: showId,
  sofa: z.string().regex(/^[A-F][1357]$/),
});
const pay = z.strictObject({ method: z.enum(["SALDO", "DEBIT"]) });
export function createApi(
  db: Database,
  verify: Verify,
  clock = () => new Date(),
) {
  const app = express();
  const server = createServer(app);
  const io = new Server(server, {
    transports: ["websocket"],
    maxHttpBufferSize: 1024,
    serveClient: false,
  });
  const bookings = new Reservations(
    db,
    (show) => io.to(show).emit("seats:changed", show),
    clock,
  );
  io.on("connection", (socket) => {
    const show = socket.handshake.query.show;
    if (
      typeof show !== "string" ||
      !showId.safeParse(show).success ||
      !screenings(clock()).some((x) => x.id === show)
    )
      return socket.disconnect(true);
    socket.join(show);
    socket.emit("seats:changed", show);
  });
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet(), cors({ origin: false }), express.json({ limit: "4kb" }));
  app.get("/health", async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    const commit = process.env.SOURCE_COMMIT ?? "";
    res.json({
      ok: true,
      service: "pijar",
      revision: /^[a-f0-9]{40}$/.test(commit) ? commit.slice(0, 12) : null,
      payment: "simulation",
      realtime: "websocket",
      auth: "firebase",
    });
  });
  const api = express.Router();
  app.use("/api/v1", api);
  api.use(async (req, res, next) => {
    const start = Date.now();
    res.set("Cache-Control", "no-store");
    res.on("finish", () =>
      console.log(
        req.method,
        req.route?.path ?? "/",
        res.statusCode,
        Date.now() - start,
      ),
    );
    // Persist rate windows across deployments, without storing client IPs.
    const minute = Math.floor(start / 60000);
    const bucket = createHash("sha256")
      .update([req.ip, minute, req.method].join("|"))
      .digest("hex");
    const { hits } = await db.rateWindow.upsert({
      where: { bucket },
      create: { bucket, hits: 1, until: new Date((minute + 1) * 60000) },
      update: { hits: { increment: 1 } },
    });
    if (hits > (req.method === "GET" ? 240 : 40))
      throw new ApiError(429, "Terlalu banyak permintaan. Coba lagi sebentar.");
    next();
  });
  api.get("/catalog", (_req, res) => {
    const now = clock();
    res.json({
      movies,
      cinemas,
      sofas,
      price,
      fee,
      now,
      shows: screenings(now),
    });
  });
  api.get("/shows/:show/seats", async (req, res) => {
    res.json(await bookings.seats(showId.parse(req.params.show)));
  });
  api.use(async (req, res, next) => {
    const token = req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new ApiError(401, "Masuk untuk melanjutkan.");
    res.locals.user = await verify(token);
    next();
  });
  api.post("/bookings", async (req, res) => {
    res
      .status(201)
      .json(await bookings.hold(res.locals.user, hold.parse(req.body)));
  });
  api.delete("/bookings/:id", async (req, res) => {
    await bookings.cancel(res.locals.user.uid, id.parse(req.params.id));
    res.json({ ok: true });
  });
  api.post("/bookings/:id/simulate", async (req, res) => {
    res.json(
      await bookings.complete(
        res.locals.user.uid,
        id.parse(req.params.id),
        pay.parse(req.body).method,
      ),
    );
  });
  api.get("/tickets", async (_req, res) => {
    res.json({
      tickets: await bookings.tickets(res.locals.user.uid),
      now: clock(),
    });
  });
  app.use((_req, res) => {
    res.status(404).json({ error: "Halaman tidak ditemukan." });
  });
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (
      err instanceof z.ZodError ||
      err.type === "entity.parse.failed" ||
      err.type === "entity.too.large"
    ) {
      res.status(400).json({ error: "Data permintaan tidak valid." });
      return;
    }
    console.error("Request failed", err.name, err.code ?? "");
    res.status(500).json({ error: "Layanan sedang bermasalah. Coba lagi." });
  };
  app.use(errors);
  return { app, server, io, bookings };
}
