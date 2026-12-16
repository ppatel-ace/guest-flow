FROM node:22 AS builder

WORKDIR /app

COPY package.json package-lock.json .npmrc ./

# External Docker hosts cannot resolve either Replit package-firewall hostname.
# Normalize only the image's copy; keep versions and integrity hashes unchanged.
RUN sed -E -i 's#https?://package-firewall\.replit\.(local|internal)/npm/#https://registry.npmjs.org/#g' package-lock.json \
    && npm install -g npm@11 \
    && npm ci --ignore-scripts

COPY . .

# COPY restores the workspace lockfile, so normalize again before build/prune.
RUN sed -E -i 's#https?://package-firewall\.replit\.(local|internal)/npm/#https://registry.npmjs.org/#g' package-lock.json \
    && npm run build

# Prune dev/optional deps in-place — no install scripts run, just directory removal
RUN npm prune --omit=dev --omit=optional

FROM node:22-alpine AS runner

WORKDIR /app

# Copy the already-pruned node_modules — no second npm install needed
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/migrations ./migrations
COPY --from=builder --chown=node:node /app/server/data ./server/data
COPY --chown=node:node package.json ./

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health/live').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.cjs"]
