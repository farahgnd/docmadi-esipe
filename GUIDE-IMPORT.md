# Remplir la base avec les 100 patients fictifs

## Contenu
- `data/csv/` : 16 fichiers CSV (37 842 lignes) tirés du jeu de données synthétique de l'équipe Data.
- `infra/importer-csv.js` : importe ces fichiers dans la base, en une seule transaction.

## Commandes (depuis infra/)
```
npm install csv-parse
node importer-csv.js docmadi_test                 # base de test
node importer-csv.js docmadi --confirmer-prod     # production
node importer-csv.js docmadi_test --remplacer     # réimporter (remplace l'import précédent)
```

## À savoir
- Toutes les données sont fictives. Identifiants à partir de 1001 : les comptes de démo ne sont pas touchés.
- 6 médecins fictifs (un par centre). Le soignant de démo suit les 100 patients.
- Les 106 comptes importés n'ont pas de mot de passe : on ne peut pas s'y connecter (seuls les comptes de démo servent à la connexion).
- En cas d'erreur, rien n'est importé et le script indique le fichier et les lignes concernées.
