# Étape 2 — Espace soignant avec les vraies données

Nouveautés : API 0.3.0 (routes /api/soignant/patients, /api/soignant/patients/:id, /api/soignant/alertes,
/api/soignant/alertes/:id/traiter) et 3 écrans du Front branchés (Mes patients, Dossier patient, Alertes).
Un soignant ne voit que les patients qu'il suit ; chaque ouverture de dossier et chaque alerte traitée
est enregistrée dans le journal des accès.

## Tester en local
Terminal 1 : `cd api` puis `npm start`
Terminal 2 : `cd front` puis `npm run dev` → http://localhost:5173, compte soignant.demo@exemple.test

## Mettre en ligne (depuis la racine du projet, Docker Desktop lancé)
```
docker build -t ghcr.io/farahgnd/api-docmadi:0.3.0 ./api
docker push ghcr.io/farahgnd/api-docmadi:0.3.0
az containerapp update -n api-docmadi -g rg-docmadi-infra --image ghcr.io/farahgnd/api-docmadi:0.3.0

docker build --build-arg VITE_API_URL=https://api-docmadi.proudpond-202c07b9.francecentral.azurecontainerapps.io -t ghcr.io/farahgnd/front-docmadi:0.2.0 ./front
docker push ghcr.io/farahgnd/front-docmadi:0.2.0
az containerapp update -n front-docmadi -g rg-docmadi-infra --image ghcr.io/farahgnd/front-docmadi:0.2.0
```
Si Azure répond « MFA » : `az login --tenant upecnumerique.onmicrosoft.com --use-device-code`.
