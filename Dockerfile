FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY api/ ./api/
COPY server/ ./server/
COPY public/ ./public/
COPY serve.mjs ./

USER node
EXPOSE 8080
CMD ["node", "serve.mjs"]
