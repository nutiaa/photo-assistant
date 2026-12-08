FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY index.html ./
COPY src ./src
COPY shared ./shared
COPY assets ./assets
COPY server ./server
COPY scripts ./scripts
RUN npm run build && mkdir -p /var/data && chown -R node:node /app /var/data
USER node
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/var/data/photo.sqlite
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/index.js"]
