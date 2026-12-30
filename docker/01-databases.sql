-- Одна локальная установка PostgreSQL изображает три независимые системы.
-- В жизни это разные серверы, поэтому приложение подключается к ним отдельно.
-- CREATEDB нужен только `prisma migrate dev`: он проверяет миграции на временной базе
CREATE ROLE quotes LOGIN CREATEDB PASSWORD 'quotes';
CREATE ROLE market_reader LOGIN PASSWORD 'market_reader';
CREATE ROLE warehouse_app LOGIN PASSWORD 'warehouse_app';

CREATE DATABASE quotes OWNER quotes;
CREATE DATABASE market;
CREATE DATABASE warehouse;

-- Отдельные копии для автотестов
CREATE DATABASE quotes_test OWNER quotes;
CREATE DATABASE market_test;
CREATE DATABASE warehouse_test;

\connect market
\i /docker-entrypoint-initdb.d/external/market.sql
\connect market_test
\i /docker-entrypoint-initdb.d/external/market.sql
\connect warehouse
\i /docker-entrypoint-initdb.d/external/warehouse.sql
\connect warehouse_test
\i /docker-entrypoint-initdb.d/external/warehouse.sql
