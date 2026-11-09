# Image légère Node.js 22 (Alpine)
FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /app

# Dépendances d'abord (meilleur cache), en production uniquement
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Code de l'API
COPY src ./src

# Pas de root dans le conteneur : l'utilisateur "node" fourni par l'image
USER node

EXPOSE 3000

CMD ["node", "src/index.js"]
