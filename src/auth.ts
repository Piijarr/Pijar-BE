import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { Profile } from "./generated/prisma/client.js";
import { ApiError } from "./booking.js";

export type Verify = (token: string) => Promise<Profile>;
export function firebaseVerifier(projectId: string): Verify {
  if (!projectId || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new Error("Firebase production configuration required");
  const auth = getAuth(initializeApp({ projectId }));
  return async (token) => {
    const identity = await auth.verifyIdToken(token).catch(() => {
      throw new ApiError(401, "Sesi tidak valid. Masuk lagi.");
    });
    const email = identity.email;
    if (
      !email ||
      !["password", "google.com"].includes(identity.firebase.sign_in_provider)
    )
      throw new ApiError(403, "Gunakan Google atau email.");
    return {
      uid: identity.uid,
      email,
      name: (identity.name || email.split("@")[0]).slice(0, 80),
    };
  };
}
