ARG MARKETCLAW_BUILD_COMMIT
ARG MARKETCLAW_RELEASE_TAG
ARG SOURCE_DATE_EPOCH=0

FROM node:22.23.2-alpine3.23@sha256:46825fbbd4e996a78b7a2cdc08d75e38a5a505bdab95dcda55605359bf124bc6 AS deps
RUN apk add --no-cache --upgrade \
      libcrypto3=3.5.10-r0 \
      libssl3=3.5.10-r0 \
    && npm install --global npm@11.19.1 \
    && npm cache clean --force \
    && rm -rf /root/.npm /tmp/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci
RUN npx prisma generate

FROM node:22.23.2-alpine3.23@sha256:46825fbbd4e996a78b7a2cdc08d75e38a5a505bdab95dcda55605359bf124bc6 AS builder
RUN apk add --no-cache --upgrade \
      libcrypto3=3.5.10-r0 \
      libssl3=3.5.10-r0 \
    && npm install --global npm@11.19.1 \
    && npm cache clean --force \
    && rm -rf /root/.npm /tmp/*
WORKDIR /app
ARG MARKETCLAW_BUILD_COMMIT
ARG MARKETCLAW_RELEASE_TAG
ENV MARKETCLAW_BUILD_COMMIT=${MARKETCLAW_BUILD_COMMIT}
ENV MARKETCLAW_RELEASE_TAG=${MARKETCLAW_RELEASE_TAG}
ENV MARKETCLAW_RELEASE_BUILD_REQUIRED=true
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22.23.2-alpine3.23@sha256:46825fbbd4e996a78b7a2cdc08d75e38a5a505bdab95dcda55605359bf124bc6 AS prod-deps
RUN apk add --no-cache --upgrade \
      libcrypto3=3.5.10-r0 \
      libssl3=3.5.10-r0 \
    && npm install --global npm@11.19.1 \
    && npm cache clean --force \
    && rm -rf /root/.npm /tmp/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci --omit=dev
RUN npx prisma generate

FROM node:22.23.2-alpine3.23@sha256:46825fbbd4e996a78b7a2cdc08d75e38a5a505bdab95dcda55605359bf124bc6 AS runner
RUN apk add --no-cache --upgrade \
      libcrypto3=3.5.10-r0 \
      libssl3=3.5.10-r0 \
    && npm install --global npm@11.19.1 \
    && npm cache clean --force \
    && rm -rf /root/.npm /tmp/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /app/.next ./.next
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder --chown=node:node /app/prisma/migrations ./prisma/migrations
COPY --from=builder --chown=node:node /app/scripts/start.js ./scripts/start.js
COPY --from=builder --chown=node:node /app/scripts/recover-yuanpei-accounts.js ./scripts/recover-yuanpei-accounts.js
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
