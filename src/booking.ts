import { randomBytes } from "node:crypto";
import { fee, pair, price, screenings, sofas } from "./catalog.js";
import type { Database } from "./database.js";
import type {
  Booking,
  PaymentMethod,
  Profile,
} from "./generated/prisma/client.js";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function present(order: Booking) {
  const {
    id,
    show,
    film,
    cinema,
    studio,
    sofa,
    startsAt,
    price,
    fee,
    status,
    expiresAt,
    method,
    paidAt,
    code,
  } = order;
  return {
    id,
    show,
    film,
    cinema,
    studio,
    sofa,
    seats: pair(sofa),
    startsAt,
    price,
    fee,
    total: price + fee,
    status,
    expiresAt,
    method,
    paidAt,
    code,
    simulation: true,
  };
}
function unavailable() {
  return new ApiError(409, "Sofa sudah terisi. Pilih sofa lain.");
}
function missing() {
  return new ApiError(404, "Pesanan tidak ditemukan.");
}
export class Reservations {
  constructor(
    private db: Database,
    private updated: (show: string) => void,
    private now = () => new Date(),
  ) {}
  private show(id: string) {
    const show = screenings(this.now()).find((x) => x.id === id);
    if (!show)
      throw new ApiError(410, "Jadwal sudah ditutup. Pilih jam tayang lain.");
    return show;
  }
  async seats(id: string) {
    this.show(id);
    const active = await this.db.booking.findMany({
      where: {
        show: id,
        OR: [
          { status: "PAID" },
          { status: "HELD", expiresAt: { gt: this.now() } },
        ],
      },
      select: { sofa: true },
    });
    return { show: id, occupied: active.map((s) => s.sofa) };
  }
  async hold(
    user: Profile,
    input: { show: string; sofa: string; key: string },
  ) {
    const { sofa, key, show } = input;
    if (!sofas.includes(sofa))
      throw new ApiError(400, "Nomor sofa tidak valid.");
    const now = this.now();
    const result = await this.db
      .$transaction(
        async (tx) => {
          // Updating the profile serializes retries from the same account.
          await tx.profile.upsert({
            where: { uid: user.uid },
            create: user,
            update: { email: user.email, name: user.name },
          });
          const existing = await tx.booking.findUnique({
            where: { uid_key: { uid: user.uid, key } },
          });
          if (existing) {
            if (existing.show !== show || existing.sofa !== sofa)
              throw new ApiError(409, "Pilihan pesanan sudah berubah.");
            if (
              existing.status === "PAID" ||
              (existing.status === "HELD" &&
                existing.expiresAt &&
                existing.expiresAt > now)
            )
              return existing;
            throw new ApiError(410, "Waktu pemesanan habis. Pilih sofa lagi.");
          }
          const slot = this.show(show);
          await tx.booking.updateMany({
            where: { show, sofa, status: "HELD", expiresAt: { lte: now } },
            data: { status: "EXPIRED" },
          });
          const current = await tx.booking.findFirst({
            where: { uid: user.uid, status: "HELD", expiresAt: { gt: now } },
          });
          if (current) {
            if (current.show === show && current.sofa === sofa) return current;
            throw new ApiError(
              409,
              "Selesaikan atau batalkan pesanan di Tiketku dulu.",
            );
          }
          // The partial unique index is the final arbiter for concurrent seat requests.
          return tx.booking.create({
            data: {
              uid: user.uid,
              key,
              show,
              sofa,
              film: slot.film,
              cinema: slot.cinema,
              studio: slot.studio,
              price,
              fee,
              startsAt: slot.startsAt,
              status: "HELD",
              expiresAt: new Date(now.getTime() + 300000),
            },
          });
        },
        { timeout: 15000 },
      )
      .catch((err) => {
        if (err.code === "P2002") throw unavailable();
        throw err;
      });
    this.updated(show);
    return present(result);
  }
  async complete(uid: string, id: string, method: PaymentMethod) {
    const now = this.now();
    // Simulation only. No card data, balance changes or external payment service.
    const paid = await this.db.booking.updateManyAndReturn({
      where: {
        id,
        uid,
        status: "HELD",
        expiresAt: { gt: now },
        startsAt: { gt: now },
      },
      data: {
        status: "PAID",
        method,
        paidAt: now,
        expiresAt: null,
        code: "PJR" + randomBytes(8).toString("hex").toUpperCase(),
      },
    });
    if (paid.length) {
      this.updated(paid[0].show);
      return present(paid[0]);
    }
    const old = await this.db.booking.findFirst({ where: { id, uid } });
    if (!old) throw missing();
    if (old.status === "PAID") return present(old);
    throw new ApiError(
      410,
      "Pesanan dibatalkan atau kedaluwarsa. Silakan pilih sofa lagi.",
    );
  }
  async cancel(uid: string, id: string) {
    const cancelled = await this.db.booking.updateManyAndReturn({
      where: { id, uid, status: "HELD" },
      data: { status: "CANCELLED" },
    });
    if (cancelled.length) {
      this.updated(cancelled[0].show);
      return;
    }
    const old = await this.db.booking.findFirst({ where: { id, uid } });
    if (!old) throw missing();
    if (old.status === "PAID")
      throw new ApiError(409, "Tiket sudah diterbitkan.");
  }
  async tickets(uid: string) {
    return (
      await this.db.booking.findMany({
        where: {
          uid,
          OR: [
            { status: "PAID" },
            { status: "HELD", expiresAt: { gt: this.now() } },
          ],
        },
        orderBy: { startsAt: "desc" },
      })
    ).map(present);
  }
  async expire() {
    const expired = await this.db.booking.updateManyAndReturn({
      where: { status: "HELD", expiresAt: { lte: this.now() } },
      data: { status: "EXPIRED" },
      select: { show: true },
    });
    for (const show of new Set(expired.map((x) => x.show))) this.updated(show);
    await this.db.rateWindow.deleteMany({
      where: { until: { lt: this.now() } },
    });
  }
}
