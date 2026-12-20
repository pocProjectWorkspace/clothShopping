-- Runs once when the postgres volume is first created.
-- kapda      : local development database
-- kapda_test : throwaway database the API e2e tests migrate from zero on every run
CREATE DATABASE kapda_test OWNER kapda;
