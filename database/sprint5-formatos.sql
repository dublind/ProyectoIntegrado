-- Bidón de 10 L como segundo formato (levantamiento docs/levantamiento-bidon-10l.md, fase 1).
-- Catálogo de formatos con precio y espacio en el furgón; cada pedido de entrega guarda su formato
-- y el libro de inventario lleva el saldo por formato. Idempotente: se aplica en cada inicio.

-- Catálogo: precio de venta, litros y cupos que ocupa cada bidón en el furgón (20 L = 1 cupo)
ALTER TABLE producto ADD COLUMN IF NOT EXISTS litros INTEGER;
ALTER TABLE producto ADD COLUMN IF NOT EXISTS precio NUMERIC(12,2);
ALTER TABLE producto ADD COLUMN IF NOT EXISTS cupos NUMERIC(5,2);
UPDATE producto SET nombre = 'Bidón 20 L', litros = 20, precio = 3500, cupos = 1
WHERE codigo = 'BIDON' AND litros IS NULL;
-- PENDIENTE DE VALIDACIÓN con el cliente: precio y equivalencia en el furgón (el administrador los edita)
INSERT INTO producto (codigo, nombre, litros, precio, cupos)
VALUES ('BIDON_10', 'Bidón 10 L', 10, 2000, 0.5)
ON CONFLICT (codigo) DO NOTHING;
UPDATE producto SET litros = 20 WHERE litros IS NULL;
UPDATE producto SET precio = 3500 WHERE precio IS NULL;
UPDATE producto SET cupos = 1 WHERE cupos IS NULL;
ALTER TABLE producto ALTER COLUMN litros SET NOT NULL;
ALTER TABLE producto ALTER COLUMN precio SET NOT NULL;
ALTER TABLE producto ALTER COLUMN cupos SET NOT NULL;
ALTER TABLE producto DROP CONSTRAINT IF EXISTS producto_valores_validos;
ALTER TABLE producto ADD CONSTRAINT producto_valores_validos CHECK (litros > 0 AND precio > 0 AND cupos > 0);

-- Formato de cada pedido de entrega; los pedidos anteriores eran todos de 20 L.
-- Un retiro de envases no tiene formato propio: recoge lo que el cliente tenga pendiente.
ALTER TABLE pedido ADD COLUMN IF NOT EXISTS id_producto INTEGER REFERENCES producto (id_producto);
UPDATE pedido SET id_producto = (SELECT id_producto FROM producto WHERE codigo = 'BIDON')
WHERE id_producto IS NULL AND tipo = 'entrega';
ALTER TABLE pedido DROP CONSTRAINT IF EXISTS pedido_producto_entrega;
ALTER TABLE pedido ADD CONSTRAINT pedido_producto_entrega CHECK (tipo = 'retiro' OR id_producto IS NOT NULL);

-- Inserciones que no indican formato (datos de prueba o clientes antiguos) quedan como 20 L
CREATE OR REPLACE FUNCTION pedido_producto_por_defecto() RETURNS trigger AS $$
BEGIN
  IF NEW.id_producto IS NULL AND NEW.tipo = 'entrega' THEN
    NEW.id_producto := (SELECT id_producto FROM producto WHERE codigo = 'BIDON');
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS pedido_producto ON pedido;
CREATE TRIGGER pedido_producto BEFORE INSERT ON pedido
FOR EACH ROW EXECUTE FUNCTION pedido_producto_por_defecto();

-- Cupos que ocupa cada parada en el furgón (un retiro cuenta un cupo por envase)
CREATE OR REPLACE VIEW v_parada_cupos AS
SELECT pa.id, pa.turno_id, pa.pedido_id, pa.estado, p.id_producto, pa.cantidad,
       pa.cantidad * COALESCE(pr.cupos, 1) AS cupos
FROM parada pa
JOIN pedido p ON p.id_pedido = pa.pedido_id
LEFT JOIN producto pr ON pr.id_producto = p.id_producto;

-- Lo que lleva cada turno a bordo, por formato
CREATE OR REPLACE VIEW v_carga_turno_producto AS
SELECT m.turno_id, m.id_producto,
       COALESCE(SUM(CASE WHEN ud.codigo = 'TRANSITO' AND m.condicion_destino = 'LLENO' THEN m.cantidad END), 0)
     - COALESCE(SUM(CASE WHEN uo.codigo = 'TRANSITO' AND m.condicion_origen = 'LLENO' THEN m.cantidad END), 0) AS llenos,
       COALESCE(SUM(CASE WHEN ud.codigo = 'TRANSITO' AND m.condicion_destino = 'VACIO' THEN m.cantidad END), 0)
     - COALESCE(SUM(CASE WHEN uo.codigo = 'TRANSITO' AND m.condicion_origen = 'VACIO' THEN m.cantidad END), 0) AS vacios
FROM movimiento_inventario m
JOIN ubicacion uo ON uo.id_ubicacion = m.id_ubicacion_origen
JOIN ubicacion ud ON ud.id_ubicacion = m.id_ubicacion_destino
WHERE m.turno_id IS NOT NULL
GROUP BY m.turno_id, m.id_producto;

ALTER TABLE producto ENABLE ROW LEVEL SECURITY;
