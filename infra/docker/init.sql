-- Initialisation du PostgreSQL LOCAL (docker-compose.yml), exécutée une seule fois
-- à la création du volume. Reproduit l'organisation d'Azure : base docmadi_test,
-- compte applicatif api_test et compte de lecture data_lecture, sans droits de structure.
-- Aucun mot de passe : l'accès local se fait en "trust", uniquement sur 127.0.0.1.

CREATE ROLE api_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE data_lecture LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

CREATE DATABASE docmadi_test;

\connect docmadi_test

REVOKE CONNECT, TEMPORARY ON DATABASE docmadi_test FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE docmadi_test TO api_test, data_lecture;
GRANT USAGE ON SCHEMA public TO api_test, data_lecture;
