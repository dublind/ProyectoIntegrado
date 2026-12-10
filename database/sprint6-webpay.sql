-- Webpay Plus en el ambiente de integración de Transbank (PBI 61).
-- Idempotente: se aplica en cada inicio, también sobre bases que ya existen.
-- No guarda credenciales. El token y la orden identifican cada intento.

ALTER TABLE pago ADD COLUMN IF NOT EXISTS enlace_token TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_token TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_buy_order TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_session TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_url TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_creado TIMESTAMPTZ;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_estado TEXT;
ALTER TABLE pago ADD COLUMN IF NOT EXISTS webpay_resultado JSONB;

ALTER TABLE pago DROP CONSTRAINT IF EXISTS ck_pago_enlace_token;
ALTER TABLE pago ADD CONSTRAINT ck_pago_enlace_token CHECK (
  enlace_token IS NULL OR enlace_token ~ '^[a-f0-9]{64}$'
);
ALTER TABLE pago DROP CONSTRAINT IF EXISTS ck_pago_webpay_orden;
ALTER TABLE pago ADD CONSTRAINT ck_pago_webpay_orden CHECK (
  webpay_buy_order IS NULL OR webpay_buy_order ~ '^[A-Za-z0-9]{1,26}$'
);
ALTER TABLE pago DROP CONSTRAINT IF EXISTS ck_pago_webpay_sesion;
ALTER TABLE pago ADD CONSTRAINT ck_pago_webpay_sesion CHECK (
  webpay_session IS NULL OR webpay_session ~ '^[A-Za-z0-9]{1,61}$'
);
ALTER TABLE pago DROP CONSTRAINT IF EXISTS ck_pago_webpay_url;
ALTER TABLE pago ADD CONSTRAINT ck_pago_webpay_url CHECK (
  webpay_url IS NULL OR webpay_url ~ '^https://webpay3gint\.transbank\.cl/'
);
ALTER TABLE pago DROP CONSTRAINT IF EXISTS ck_pago_webpay_estado;
ALTER TABLE pago ADD CONSTRAINT ck_pago_webpay_estado CHECK (
  webpay_estado IS NULL OR webpay_estado IN ('INICIADA', 'AUTHORIZED', 'FAILED', 'ABORTED', 'TIMEOUT')
);

-- Un link vigente por pedido. Los intentos ya cerrados conservan su token para el retorno.
CREATE UNIQUE INDEX IF NOT EXISTS ux_pago_enlace_token
  ON pago (enlace_token) WHERE enlace_token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_pago_enlace_pendiente
  ON pago (id_pedido) WHERE codigo_estado = 'PENDIENTE' AND enlace_token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_pago_webpay_token
  ON pago (webpay_token) WHERE webpay_token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_pago_webpay_orden
  ON pago (webpay_buy_order) WHERE webpay_buy_order IS NOT NULL;

-- Transbank confirma o rechaza solo. El CHECK de pago exige un operador: este no inicia sesión.
INSERT INTO operador (username, nombre)
VALUES ('webpay', 'Transbank Webpay')
ON CONFLICT (username) DO NOTHING;

CREATE OR REPLACE VIEW v_pago_detalle AS
SELECT p.id_pago,
       p.id_pedido,
       mp.codigo AS medio,
       p.monto,
       p.numero_comprobante AS comprobante,
       p.codigo_estado AS estado,
       o.username AS validado_por,
       p.fecha_validacion,
       p.motivo_rechazo,
       p.fecha_registro,
       p.enlace_token AS enlace,
       p.webpay_estado,
       p.webpay_buy_order AS orden_webpay
FROM pago p
JOIN medio_pago mp ON mp.id_medio_pago = p.id_medio_pago
LEFT JOIN operador o ON o.id_operador = p.id_operador_validador;
