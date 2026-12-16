# syntax=docker/dockerfile:1

# ---------- Base ----------
FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# ---------- Dépendances + build ----------
FROM base AS build
ENV NODE_ENV=development
# bcrypt est un module natif : outils de compilation nécessaires.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Dépendances de production générées avec les outils natifs disponibles.
FROM build AS prod-deps
RUN npm ci --omit=dev \
    && npx prisma generate \
    && npm cache clean --force

# ---------- Runtime ----------
FROM base AS runner
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY start.sh ./start.sh

# Utilisateur non-root fourni par l'image node.
USER node

EXPOSE 3000
CMD ["sh", "start.sh"]
