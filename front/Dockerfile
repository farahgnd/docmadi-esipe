# Étape 1 : build du Front (Vite) avec l'adresse de l'API figée dans le bundle
FROM node:22-alpine AS build

WORKDIR /app

# Dépendances d'abord (meilleur cache)
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Adresse de l'API, lue par Vite au moment du build (VITE_API_URL)
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

# Étape 2 : service statique non-root (nginx sur le port 8080)
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html

USER nginx

EXPOSE 8080
