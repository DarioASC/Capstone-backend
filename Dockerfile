# Imagen del backend SRIFE (RNF06). Construcción en dos etapas: compila con todas las
# dependencias y deja en la imagen final solo lo necesario para ejecutar.
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Las fotos se guardan aquí: en producción monta un volumen o un disco persistente.
ENV UPLOADS_DIR=/data/uploads
VOLUME ["/data/uploads"]
EXPOSE 3000
CMD ["node", "dist/main.js"]
