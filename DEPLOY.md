# Déploiement gratuit — VetClinic

Stack recommandée pour démarrer à coût zéro :

| Brique | Service gratuit | Notes |
|---|---|---|
| API Fastify + WebSocket | **Render** (Docker, plan free) | Le service s'endort après ~15 min d'inactivité. |
| Base PostgreSQL | **Neon** (0,5 Go) | Utiliser `?sslmode=require` dans `DATABASE_URL`. |
| Stockage fichiers | **Cloudflare R2** (10 Go) | API S3-compatible, compatible avec le code MinIO. |
| Emails | **Brevo** (300/jour, SMTP) | `SMTP_HOST=smtp-relay.brevo.com`, port 587. |
| Dashboard Next.js | **Vercel** (Hobby) | Build automatique depuis `vetclinic-dashboard`. |
| Push mobile | **Firebase Cloud Messaging** | Gratuit. |
| App mobile | Build local (APK/AAB) | Pas d'hébergement nécessaire. |

> ⚠️ **Cron / rappels** : les cron jobs tournent dans le processus backend (`node-cron`).
> Sur un hébergement gratuit qui met le service en veille, les rappels ne partent
> pas tant que le service est endormi. Pour un vrai service de rappels, prévoir
> un plan payant, un job externe qui réveille l'API, ou déplacer le cron vers
> GitHub Actions / un worker séparé.

---

## 1. Base de données — Neon

1. Créer un projet sur <https://neon.tech>.
2. Copier la chaîne de connexion et ajouter `?sslmode=require`.
3. Les migrations seront appliquées **automatiquement** au premier démarrage du
   service Render (voir `dockerCommand` dans `render.yaml`). Si tu veux le faire
   aussi depuis ta machine :

```powershell
cd vetclinic-backend
$env:DATABASE_URL = "postgresql://...@...neon.tech/vetclinic?sslmode=require"
npx prisma migrate deploy
```

Ne **jamais** lancer `prisma db seed` en production.

## 2. Stockage — Cloudflare R2

1. Créer un bucket R2 (ex. `vetclinic-uploads`).
2. Créer un token API avec accès lecture/écriture sur ce bucket.
3. Renseigner :

```env
MINIO_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
MINIO_ROOT_USER=<ACCESS_KEY_ID>
MINIO_ROOT_PASSWORD=<SECRET_ACCESS_KEY>
MINIO_REGION=auto
MINIO_FORCE_PATH_STYLE=false
MINIO_PUBLIC_URL=https://pub-xxxxxxxx.r2.dev
```

- Créer le bucket `vetclinic-uploads` **avant** le premier démarrage (le code le
  crée automatiquement si le token a le droit `CreateBucket`).
- Activer l'accès public (r2.dev) ou brancher un domaine custom, puis mettre
  l'URL dans `MINIO_PUBLIC_URL`. Sans cela, les photos/pièces jointes sont
  stockées mais les URLs renvoyées ne sont pas lisibles publiquement.
- Sans `MINIO_PUBLIC_URL`, l'API renvoie l'URL path-style du endpoint S3
  (adaptée à MinIO local uniquement).

## 3. Backend — Render

Le fichier `render.yaml` décrit le service. Deux options :

**A. Blueprint (recommandé)** : Render → New → Blueprint → sélectionner le repo.
Renseigner les variables marquées `sync: false`.

**B. Service manuel** : New → Web Service → Docker →
- Root Directory : `vetclinic-backend`
- Dockerfile : `./Dockerfile`
- Health Check Path : `/health`
- Plan : Free

Variables minimales :

```env
NODE_ENV=production
HOST=0.0.0.0
DATABASE_URL=postgresql://...?sslmode=require
JWT_SECRET=<généré automatiquement par le blueprint Render>
JWT_EXPIRES_IN=7d
CORS_ORIGIN=https://<dashboard>.vercel.app
TRUSTED_PROXY=true
MINIO_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
MINIO_ROOT_USER=<R2_ACCESS_KEY>
MINIO_ROOT_PASSWORD=<R2_SECRET_KEY>
MINIO_REGION=auto
MINIO_FORCE_PATH_STYLE=false
MAIL_MODE=smtp
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=<brevo_user>
SMTP_PASS=<brevo_smtp_key>
SMTP_FROM=VetClinic <no-reply@mondomaine.tld>
GOOGLE_CLIENT_ID=<google_client_id>
FIREBASE_SERVICE_ACCOUNT_JSON=<json brut ou base64>
```

Le blueprint `render.yaml` renseigne déjà la commande de démarrage :

```bash
npx prisma migrate deploy && node dist/server.js
```

Le port est lu depuis `PORT` (injecté par Render).

## 4. Dashboard — Vercel

1. Importer le repo sur Vercel.
2. Root Directory : `vetclinic-dashboard`.
3. Variable d'environnement :

```env
BACKEND_URL=https://vetclinic-api.onrender.com
```

Le dashboard est ensuite accessible sur `https://<projet>.vercel.app`.

## 5. Application Flutter

Construire l'APK/AAB avec l'URL de l'API de production :

```powershell
cd vetclinic_app
.\build-release.ps1 -ApiBaseUrl https://vetclinic-api.onrender.com
# ou un AAB pour le Play Store :
.\build-release.ps1 -ApiBaseUrl https://vetclinic-api.onrender.com -Target appbundle
```

Sans `--dart-define=API_BASE_URL=...`, l'app garde `10.0.2.2:3000` (émulateur)
et ne peut pas joindre la production.

---

## Vérifications après déploiement

```powershell
# Santé (doit renvoyer 200 + status ok)
Invoke-RestMethod https://vetclinic-api.onrender.com/health

# Les migrations sont bien appliquées
cd vetclinic-backend
$env:DATABASE_URL = "..."
npx prisma migrate status
```

- Se connecter au dashboard avec un compte réel (pas les comptes de démo).
- Tester un upload de document (R2).
- Tester un email (mot de passe oublié) — vérifier les logs Render.
- Tester le chat WebSocket entre deux clients.
- Vérifier que `/docs` renvoie 404 en production.
