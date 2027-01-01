import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { io as socket } from "socket.io-client";
import { database } from "../src/database.js";
import { createApi } from "../src/server.js";
import { ApiError } from "../src/booking.js";
import { screenings, dayAt, pair, sofas } from "../src/catalog.js";

test("Jadwal Asia/Jakarta dan enam baris Sofa Duo", () => {
  const end = new Date("2027-01-01T17:01:00Z");
  assert.equal(dayAt(end), "2027-01-02");
  const shows = screenings(end);
  assert.equal(new Set(shows.map((s) => s.id)).size, 6 * 6 * 3 * 4);
  assert.equal(shows[0].startsAt.toISOString(), "2027-01-02T05:30:00.000Z");
  assert.equal(sofas.length, 24);
  assert.equal(pair("F7"), "F7, F8");
  assert.throws(() => pair("F8"));
});
test("Pemesanan dua akun di PostgreSQL", async (t) => {
  const url = process.env.DATABASE_URL;
  assert.ok(
    url && new URL(url).pathname.endsWith("_test"),
    "Gunakan database dengan akhiran _test",
  );
  const db = database(url);
  const run = randomUUID();
  let now = new Date("2027-02-01T00:00:00Z");
  const { server, io, bookings } = createApi(
    db,
    async (name) => {
      if (name !== "a" && name !== "b")
        throw new ApiError(401, "Sesi tidak valid");
      return { uid: run + name, name, email: name + "@example.com" };
    },
    () => now,
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const api = request(server);
  const { body } = await api.get("/api/v1/catalog").expect(200);
  const show = body.shows[0].id;
  const seatPath = "/api/v1/shows/" + show + "/seats";
  const client = socket(
    "http://127.0.0.1:" + (server.address() as AddressInfo).port,
    {
      transports: ["websocket"],
      query: { show },
      reconnection: false,
      autoConnect: false,
    },
  );
  t.after(async () => {
    client.disconnect();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await db.booking.deleteMany({ where: { uid: { startsWith: run } } });
    await db.profile.deleteMany({ where: { uid: { startsWith: run } } });
    await db.$disconnect();
  });
  await t.test(
    "Health menampilkan revisi pendek dan mode simulasi",
    async () => {
      const previous = process.env.SOURCE_COMMIT;
      try {
        process.env.SOURCE_COMMIT = "0123456789abcdef0123456789abcdef01234567";
        const { body } = await api.get("/health").expect(200);
        assert.equal(body.revision, "0123456789ab");
        assert.equal(body.payment, "simulation");
        process.env.SOURCE_COMMIT = "HEAD";
        assert.equal((await api.get("/health")).body.revision, null);
      } finally {
        if (previous === undefined) delete process.env.SOURCE_COMMIT;
        else process.env.SOURCE_COMMIT = previous;
      }
    },
  );
  await t.test("WebSocket hanya mengirim id jadwal", async () => {
    const initial = once(client, "seats:changed", {
      signal: AbortSignal.timeout(8000),
    });
    client.connect();
    assert.deepEqual(await initial, [show]);
  });
  const auth = (who: string) => ({ Authorization: "Bearer " + who });
  const input = { show, sofa: "C3", key: randomUUID() };
  const reserve = (name: string, data: object) =>
    api.post("/api/v1/bookings").set(auth(name)).send(data);
  const tickets = (name: string) => api.get("/api/v1/tickets").set(auth(name));
  await t.test("Tolak sesi invalid, harga palsu dan data kartu", async () => {
    await api.get("/api/v1/tickets").expect(401);
    await tickets("x").expect(401);
    await reserve("a", { ...input, price: 5 }).expect(400);
    await reserve("a", { ...input, sofa: "B2" }).expect(400);
    await reserve("a", { ...input, cardNumber: "example" }).expect(400);
  });
  const changed = once(client, "seats:changed", {
    signal: AbortSignal.timeout(20000),
  });
  const racers = await Promise.all(
    ["a", "b"].map((name) => reserve(name, input)),
  );
  const winner = racers[0].status === 201 ? "a" : "b";
  const loser = winner === "a" ? "b" : "a";
  const held = racers.find((r) => r.status === 201)?.body;
  await t.test("Satu akun menang, pengulangan idempoten", async () => {
    assert.deepEqual(racers.map((x) => x.status).sort(), [201, 409]);
    assert.deepEqual(await changed, [show]);
    assert.equal(held.code, null);
    assert.equal(held.total, 146000);
    assert.equal((await reserve(winner, input)).body.id, held.id);
    await reserve(winner, { ...input, sofa: "D1" }).expect(409);
    assert.deepEqual((await api.get(seatPath)).body.occupied, ["C3"]);
  });
  const path = "/api/v1/bookings/" + held.id;
  const pay = (who: string) =>
    api
      .post(path + "/simulate")
      .set(auth(who))
      .send({ method: "SALDO" });
  await t.test("Isolasi pemilik dan pembayaran simulasi sekali", async () => {
    await api.delete(path).set(auth(loser)).expect(404);
    await pay(loser).expect(404);
    assert.deepEqual((await tickets(loser)).body.tickets, []);
    const paid = (await pay(winner).expect(200)).body;
    assert.equal(paid.status, "PAID");
    assert.equal(paid.seats, "C3, C4");
    assert.match(paid.code, /^PJR[A-F0-9]{16}$/);
    assert.equal(paid.code, (await pay(winner)).body.code);
    assert.equal(paid.code, (await tickets(winner)).body.tickets[0].code);
    await api.delete(path).set(auth(winner)).expect(409);
  });
  await t.test("Pembatalan dan kedaluwarsa membuka sofa kembali", async () => {
    const hold = await reserve(loser, {
      show,
      sofa: "F7",
      key: randomUUID(),
    }).expect(201);
    now = new Date(now.getTime() + 301000);
    await api
      .post("/api/v1/bookings/" + hold.body.id + "/simulate")
      .set(auth(loser))
      .send({ method: "DEBIT" })
      .expect(410);
    const replacement = await reserve(winner, {
      show,
      sofa: "F7",
      key: randomUUID(),
    }).expect(201);
    await api
      .delete("/api/v1/bookings/" + replacement.body.id)
      .set(auth(winner))
      .expect(200);
    await bookings.expire();
    assert.deepEqual((await api.get(seatPath)).body.occupied, ["C3"]);
    now = new Date("2027-02-01T06:00:00Z");
    await api.get(seatPath).expect(410);
  });
});
