# The match server alone. The game itself is published separately.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY client/package.json client/
COPY shared shared
COPY server server
RUN npm ci --omit=dev -w server -w shared --include-workspace-root
ENV NODE_ENV=production PORT=2567
EXPOSE 2567
USER node
CMD ["npm", "start"]
