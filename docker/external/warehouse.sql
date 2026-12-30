-- Внешняя складская система: товары, остатки по складам и резервы.
CREATE TABLE products (
  sku  text PRIMARY KEY,
  name text NOT NULL,
  unit text NOT NULL
);

CREATE TABLE stock (
  sku            text NOT NULL REFERENCES products (sku),
  warehouse_code text NOT NULL,
  on_hand        integer NOT NULL CHECK (on_hand >= 0),
  reserved       integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  PRIMARY KEY (sku, warehouse_code),
  -- Последний рубеж: база не даст зарезервировать больше, чем есть
  CONSTRAINT stock_not_oversold CHECK (reserved <= on_hand)
);

CREATE TABLE reservations (
  key        text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reservation_lines (
  reservation_key text NOT NULL REFERENCES reservations (key) ON DELETE CASCADE,
  sku             text NOT NULL,
  warehouse_code  text NOT NULL,
  quantity        integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (reservation_key, sku, warehouse_code),
  FOREIGN KEY (sku, warehouse_code) REFERENCES stock (sku, warehouse_code)
);

INSERT INTO products (sku, name, unit) VALUES
  ('GLV-NIT-M', 'Перчатки нитриловые, размер M, 100 шт.', 'уп.'),
  ('MSK-3L-50', 'Маски трёхслойные, 50 шт.', 'уп.'),
  ('SYR-05-100', 'Шприцы 5 мл, 100 шт.', 'уп.'),
  ('BND-ST-10', 'Бинты стерильные, 10 шт.', 'уп.'),
  ('THR-INF-01', 'Термометр инфракрасный', 'шт.'),
  ('TON-AUT-02', 'Тонометр автоматический', 'шт.');

INSERT INTO stock (sku, warehouse_code, on_hand) VALUES
  ('GLV-NIT-M', 'MSK', 900), ('GLV-NIT-M', 'SPB', 350),
  ('MSK-3L-50', 'MSK', 2400), ('MSK-3L-50', 'SPB', 600),
  ('SYR-05-100', 'MSK', 480),
  ('BND-ST-10', 'MSK', 1200), ('BND-ST-10', 'SPB', 800),
  ('THR-INF-01', 'MSK', 60), ('THR-INF-01', 'SPB', 25),
  ('TON-AUT-02', 'SPB', 40);

GRANT SELECT ON products TO warehouse_app;
GRANT SELECT, UPDATE ON stock TO warehouse_app;
GRANT SELECT, INSERT ON reservations, reservation_lines TO warehouse_app;
