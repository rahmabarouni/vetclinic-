import { FastifyInstance } from "fastify";
import type { NotificationType } from "@prisma/client";
import { cert, getApps, initializeApp, type Credential } from "firebase-admin";
import { getMessaging } from "firebase-admin/messaging";

/**
 * Charge les credentials Firebase depuis :
 * - FIREBASE_SERVICE_ACCOUNT_JSON : JSON brut ou JSON encodé en base64
 *   (recommandé sur les hébergeurs qui ne montent pas de fichiers) ;
 * - FIREBASE_SERVICE_ACCOUNT_PATH : chemin vers le fichier JSON (local/VPS).
 */
function getFirebaseCredential(): Credential | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      const json = raw.startsWith("{")
        ? raw
        : Buffer.from(raw, "base64").toString("utf8");
      return cert(JSON.parse(json));
    } catch (err) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT_JSON invalide (JSON ou base64 attendu) : ${String(err)}`,
      );
    }
  }

  const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  if (path) {
    return cert(path);
  }

  return null;
}

interface NotifyInput {
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
}

export async function notifyUser(
  fastify: FastifyInstance,
  { recipientId, type, title, body }: NotifyInput,
) {
  await fastify.prisma.notification.create({
    data: { recipientId, type, title, message: body },
  });
  await sendFcmPush(fastify, recipientId, { title, body, type });
}

export async function sendFcmPush(
  fastify: FastifyInstance,
  recipientId: string,
  { title, body, type }: { title: string; body: string; type?: string },
) {
  try {
    if (getApps().length === 0) {
      const credential = getFirebaseCredential();
      if (!credential) return;

      try {
        initializeApp({ credential });
      } catch (initErr) {
        fastify.log.error("Firebase Admin init failed: %s", String(initErr));
        return;
      }
    }

    const recipient = await fastify.prisma.user.findUnique({
      where: { id: recipientId },
      select: { fcmToken: true },
    });
    const token = recipient?.fcmToken;
    if (!token) return;

    await getMessaging().send({
      token,
      notification: { title, body },
      data: { type: type ?? "generic" },
    });
  } catch (err) {
    fastify.log.error("FCM push error: %s", String(err));
  }
}