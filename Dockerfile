FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV HOST=0.0.0.0 PORT=3100
EXPOSE 3100
USER node
CMD ["node","--import","tsx","server.ts"]
