# actual-advisor — small Node 22 image, runs TypeScript directly (type stripping).
FROM docker.io/library/node:22-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5007 \
    DATA_DIR=/data

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public

RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 5007
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:5007/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.ts"]
