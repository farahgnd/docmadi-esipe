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

## Historique récent pour la démo (`simuler-historique.js`)
Les données importées s'arrêtent début novembre 2026 : sans historique récent, l'espace patient et les graphiques
paraissent vides en démo. Ce script complète le compte `patient.demo` (et lui seul) avec des données fictives :
30 jours de saisies, greffe, ordonnance avec horaires, prises des 14 derniers jours, un rendez-vous dans 2 jours,
un échange de messages et une alerte « à surveiller ». Relançable sans doublon.
```
node simuler-historique.js docmadi_test                 # base de test
node simuler-historique.js docmadi --confirmer-prod     # production (avec l'accord de Farah)
```
Prérequis : migrations à jour (`appliquer-schema.js`), CSV importés, comptes de démo créés.
En local, `seed-local.js` le lance automatiquement.
