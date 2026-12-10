-- Creates the isolated test database alongside the main development database
-- during initial Docker container startup.
SELECT 'CREATE DATABASE seatflux_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'seatflux_test')\gexec
