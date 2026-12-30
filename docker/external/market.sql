-- Внешняя система с рыночными ценами. У приложения доступ только на чтение.
CREATE TABLE price_observations (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku         text NOT NULL,
  source      text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  observed_at timestamptz NOT NULL
);
CREATE INDEX price_observations_sku_observed_at ON price_observations (sku, observed_at DESC);

INSERT INTO price_observations (sku, source, price_cents, observed_at)
SELECT p.sku, s.source, round(p.base * (0.94 + 0.03 * s.n + 0.002 * d.day))::integer, now() - make_interval(days => d.day)
FROM (VALUES
  ('GLV-NIT-M', 62000), ('MSK-3L-50', 18500), ('SYR-05-100', 74000),
  ('BND-ST-10', 21000), ('THR-INF-01', 259000), ('TON-AUT-02', 348000)
) AS p(sku, base)
CROSS JOIN (VALUES ('exchange', 1), ('tenders', 2), ('retail', 3)) AS s(source, n)
CROSS JOIN generate_series(0, 28, 7) AS d(day);

GRANT SELECT ON price_observations TO market_reader;
