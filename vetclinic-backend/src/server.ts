import "dotenv/config";
import { buildApp } from "./app";
import { startReminderCron } from "./cron/reminders";
import { startAppointmentReminderCron } from "./cron/appointment-reminders";

async function start() {
  const fastify = await buildApp();

  startReminderCron(fastify.prisma);
  startAppointmentReminderCron(fastify);

  // Les plateformes d'hébergement (Render, Railway, Fly, Azure...) injectent
  // souvent un port dynamique via PORT. On garde 3000 en local.
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST?.trim() || "0.0.0.0";

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT invalide : "${process.env.PORT}"`);
  }

  await fastify.listen({ port, host });
  console.log(`🐾 Serveur démarré sur http://${host}:${port}`);
}

start();
