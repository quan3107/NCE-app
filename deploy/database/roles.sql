-- deploy/database/roles.sql — initial role DDL for create-roles.sh only.
-- Fail inside its transaction before touching an existing installation.
DO $bootstrap$
BEGIN
  IF current_database() <> 'nce' THEN
    RAISE EXCEPTION 'Expected the rehearsal database nce';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_available_extensions WHERE name = 'citext') THEN
    RAISE EXCEPTION 'citext must be available before migration';
  END IF;
END
$bootstrap$;

-- CREATE deliberately fails on collisions. Never repair or rotate existing roles here.
SET LOCAL password_encryption = 'scram-sha-256';
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE authenticator NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE ROLE nce_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;
CREATE ROLE nce_job_runner LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE nce TO nce_runtime, nce_job_runner;
GRANT service_role TO nce_runtime WITH ADMIN FALSE, SET TRUE, INHERIT FALSE;
