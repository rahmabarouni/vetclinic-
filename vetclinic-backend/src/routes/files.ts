import { Readable } from "node:stream";
import { FastifyInstance } from "fastify";
import { GetObjectCommand } from "@aws-sdk/client-s3";

/**
 * Sert les fichiers uploadés (photos d'animaux) depuis le bucket S3 privé.
 *
 * L'app Flutter utilise `Image.network(url)` sans en-tête Authorization :
 * il faut donc une URL publique. On limite l'accès aux clés générées par
 * /uploads (préfixe `uploads/` et suffixe aléatoire).
 */
export default async function filesRoutes(fastify: FastifyInstance) {
  fastify.get("/files/*", async (request, reply) => {
    const key = (request.params as { "*": string })["*"];

    if (!key || !key.startsWith("uploads/") || key.includes("..")) {
      return reply.code(404).send({ error: "Fichier introuvable." });
    }

    try {
      const object = await fastify.minio.s3.send(
        new GetObjectCommand({
          Bucket: fastify.minio.bucket,
          Key: key,
        }),
      );

      reply.header(
        "content-type",
        object.ContentType || "application/octet-stream",
      );
      reply.header("cache-control", "public, max-age=31536000, immutable");

      return reply.send(Readable.from(object.Body as any));
    } catch {
      return reply.code(404).send({ error: "Fichier introuvable." });
    }
  });
}
