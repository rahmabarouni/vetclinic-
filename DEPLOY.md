# Déploiement gratuit — VetClinic

Stack recommandée pour démarrer à coût zéro :

| Brique | Service gratuit | Notes |
|---|---|---|
| API Fastify + WebSocket | **Render** (Docker, plan free) | Le service s'endort après ~15 min d'inactivité. |
| Base PostgreSQL | **Neon** (0,5 Go) | Utiliser `?sslmode=require` dans `DATABASE_URL`. |
| Stockage fichiers | **Backblaze B2** (10 Go) | S3-compatible, **sans carte bancaire**. bucket privé suffit. |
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

## 2. Stockage — Backblaze B2 (sans carte bancaire)

> Cloudflare R2 demande une carte même sur le plan gratuit. Backblaze B2 offre
> 10 Go gratuits **sans carte** à l’inscription. Le bucket reste **privé** :
> l’API sert les photos via sa propre route publique `/api/v1/files/*`.

1. Créer un compte sur <https://backblaze.com/sign-up/s3> (pas de carte demandée).
2. **B2 Cloud Storage → Buckets → Create a bucket** :
   - Name : `vetclinic-uploads-tonprenom` (doit être unique dans le monde).
   - **Copie ce nom exact** : il devra être mis dans `MINIO_BUCKET`.
   - **Private** (ne pas le rendre public : cela demanderait une carte).
3. Noter l’**Endpoint** affiché sur la page du bucket, par exemple :
   `s3.eu-central-003.backblazeb2.com` → l’URL complète est
   `https://s3.eu-central-003.backblazeb2.com`.
4. **App Keys → Create Application Key** :
   - Allow access to : le bucket `vetclinic-uploads`.
   - Permissions : **Read and Write** (et **List** si disponible).
   - Copier **keyID** et **applicationKey** (affichés une seule fois).

Variables à utiliser :

```env
MINIO_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
MINIO_BUCKET=<nom exact du bucket créé dans B2>
MINIO_ROOT_USER=<keyID>
MINIO_ROOT_PASSWORD=<applicationKey>
MINIO_REGION=eu-central-003
MINIO_FORCE_PATH_STYLE=true
```

- Remplacer `eu-central-003` par la région réelle indiquée par Backblaze.
- Ne pas remplir `MINIO_PUBLIC_URL` : sur Render, l’API utilise automatiquement
  `RENDER_EXTERNAL_URL + /api/v1/files`.
- Si le nom ne correspond pas, tu auras `AccessDenied: not entitled` au
  démarrage. Vérifie `MINIO_BUCKET` et que la clé est bien autorisée sur ce bucket.
- Le bucket doit exister avant le premier démarrage. Le code ne tente plus de le
  créer chez un fournisseur externe (B2/R2) : il journalise seulement un warning.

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
MINIO_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
MINIO_BUCKET=<nom exact du bucket B2>
MINIO_ROOT_USER=<B2_KEY_ID>
MINIO_ROOT_PASSWORD=<B2_APPLICATION_KEY>
MINIO_REGION=eu-central-003
MINIO_FORCE_PATH_STYLE=true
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
sh start.sh   # exécute : npx prisma migrate deploy puis node dist/server.js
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
- Tester un upload de photo (B2) et ouvrir l’URL renvoyée dans le navigateur.
- Tester un email (mot de passe oublié) — vérifier les logs Render.
- Tester le chat WebSocket entre deux clients.
- Vérifier que `/docs` renvoie 404 en production.
