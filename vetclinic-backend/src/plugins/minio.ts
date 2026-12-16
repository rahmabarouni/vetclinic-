import fp from "fastify-plugin";
import { FastifyInstance } from "fastify";
import { S3Client, PutObjectCommand, HeadBucketCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getMinioUser, getMinioPassword } from "../validate-env";

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

// Backblaze B2 impose des noms de buckets uniques au monde : le nom est donc
// configurable. défaut = MinIO local / developpement.
const BUCKET_NAME = process.env.MINIO_BUCKET?.trim() || "vetclinic-uploads";

export interface MinioPlugin {
  s3: S3Client;
  bucket: string;
  uploadFile: (
    key: string,
    buffer: Buffer,
    contentType: string,
  ) => Promise<{ key: string; url: string }>;
  getPresignedUrl: (key: string, expiresIn?: number) => Promise<string>;
}

async function ensureBucket(
  s3: S3Client,
  bucket: string,
  allowCreate: boolean,
): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return;
  } catch (err: any) {
    // Les fournisseurs externes (B2, R2...) refusent souvent HeadBucket avec
    // une clé limitée à un seul bucket, et refusent toujours CreateBucket.
    // On ne fait jamais échouer le démarrage pour cette vérification.
    const isMissing = err.name === "NotFound" || err.$metadata?.httpStatusCode === 404;
    if (allowCreate && isMissing) {
      const { CreateBucketCommand } = await import("@aws-sdk/client-s3");
      try {
        await s3.send(new CreateBucketCommand({ Bucket: bucket }));
        return;
      } catch (createErr: any) {
        console.warn("[S3] Création du bucket impossible:", createErr.message || createErr);
        return;
      }
    }
    console.warn(
      `[S3] Bucket "${bucket}" non vérifiable (${err.name || err.Code || err.$metadata?.httpStatusCode}):`,
      err.message || err,
    );
  }
}

export default fp(async (fastify: FastifyInstance) => {
  const endpoint = process.env.MINIO_ENDPOINT || "http://localhost:9000";
  const accessKeyId = getMinioUser();
  const secretAccessKey = getMinioPassword();
  // MinIO local utilise us-east-1 + path-style. Cloudflare R2 ou un autre
  // fournisseur S3-compatible peut nécessiter "auto" et le virtual-host style.
  const region = process.env.MINIO_REGION?.trim() || "us-east-1";
  const forcePathStyle =
    process.env.MINIO_FORCE_PATH_STYLE?.trim().toLowerCase() !== "false";
  // URL publique optionnelle (R2 r2.dev / CDN / route /api/v1/files).
  // Sur Render, RENDER_EXTERNAL_URL est fourni automatiquement : on sert alors
  // les fichiers via notre propre route, ce qui évite un bucket public (et une
  // carte bancaire chez Cloudflare / Backblaze).
  const configuredPublicUrl = process.env.MINIO_PUBLIC_URL?.trim().replace(/\/+$/, "");
  const renderUrl = process.env.RENDER_EXTERNAL_URL?.trim().replace(/\/+$/, "");
  const publicUrl =
    configuredPublicUrl ||
    (renderUrl ? `${renderUrl}/api/v1/files` : undefined);

  const s3 = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
  });

  // On ne crée automatiquement le bucket qu'avec MinIO local : B2/R2 exigent
  // une clé séparée pour CreateBucket et le bucket doit déjà exister.
  const isLocalEndpoint = /localhost|127\.0\.0\.1/.test(endpoint);
  await ensureBucket(s3, BUCKET_NAME, isLocalEndpoint);

  fastify.decorate("minio", {
    s3,
    bucket: BUCKET_NAME,
    uploadFile: async (key: string, buffer: Buffer, contentType: string) => {
      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET_NAME,
          Key: key,
          Body: buffer,
          ContentType: contentType,
        }),
      );
      return {
        key,
        url: publicUrl
          ? `${publicUrl}/${key}`
          : `${endpoint}/${BUCKET_NAME}/${key}`,
      };
    },
    getPresignedUrl: async (key: string, expiresIn: number = 3600) => {
      const command = new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key });
      return getSignedUrl(s3, command, { expiresIn });
    },
  } as MinioPlugin);

  fastify.log.info("[MinIO] Client initialisé — bucket: %s, endpoint: %s", BUCKET_NAME, endpoint);
});

declare module "fastify" {
  interface FastifyInstance {
    minio: MinioPlugin;
  }
}

export { ALLOWED_MIME_TYPES, MAX_FILE_SIZE, BUCKET_NAME };
