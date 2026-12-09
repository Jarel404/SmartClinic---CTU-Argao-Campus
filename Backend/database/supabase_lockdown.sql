/* ============================================================================
   SmartClinic: lock the tables away from Supabase's public API (run once)

   Supabase can expose tables to the internet through its own API using the
   public "anon" key. SmartClinic never uses that API: only the SmartClinic
   backend talks to the database, with the database password. This script makes
   sure the "anon" and "authenticated" roles can read nothing, even if someone
   later adds the dbo schema to the API settings by mistake.

   How to run: Supabase > SQL Editor > paste > Run, after schema_postgres.sql.
   Safe to run again. Run it again after adding new tables.
   The backend is not affected: it connects as the owner (postgres) which
   ignores these rules.
   ============================================================================ */

DO $$
DECLARE t record;
BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'dbo' LOOP
        EXECUTE format('ALTER TABLE dbo.%I ENABLE ROW LEVEL SECURITY', t.tablename);  -- no policies = nobody else gets in
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA dbo FROM anon, authenticated';
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA dbo FROM anon, authenticated';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA dbo FROM anon, authenticated';
    END IF;
END $$;

/* Check: every table should show rls_on = true. */
SELECT tablename, rowsecurity AS rls_on FROM pg_tables WHERE schemaname = 'dbo' ORDER BY tablename;
