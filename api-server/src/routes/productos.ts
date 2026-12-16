
import { Router } from "express";
import pool from "../db.js";

const router = Router();
const ADMIN_PASS = process.env.ADMIN_PASSWORD ?? "mercado2024";

let categoriasPreparadas: Promise<void> | null = null;

function prepararCategorias(): Promise<void> {
  if (!categoriasPreparadas) {
    categoriasPreparadas = pool.query(`
      ALTER TABLE productos
      ADD COLUMN IF NOT EXISTS categorias_ids TEXT[]
      NOT NULL DEFAULT ARRAY[]::TEXT[]
    `).then(() => {}).catch(error => {
      categoriasPreparadas = null;
      throw error;
    });
  }

  return categoriasPreparadas;
}

router.use(async (req, res, next) => {
  if (
    !/^\/(?:productos|admin\/producto)(?:\/|$)/.test(req.path)
  ) {
    return next();
  }

  try {
    await prepararCategorias();
    next();
  } catch (error) {
    console.error("ERROR PREPARANDO CATEGORIAS:", error);
    res.status(500).json({
      ok: false,
      error: "Error preparando categorias"
    });
  }
});

function autenticado(req: any, res: any): boolean {
  const auth = req.headers.authorization ?? "";

  if (auth !== `Bearer ${ADMIN_PASS}`) {
    res.status(401).json({
      ok: false,
      error: "No autorizado"
    });
    return false;
  }

  return true;
}

function normalizarCategorias(valor: any): string[] {
  if (!Array.isArray(valor)) return [];

  return [...new Set<string>(
    valor.map((item: any) => String(item).trim())
      .filter(Boolean)
  )];
}

function normalizarProducto(
  body: any,
  id: number | string,
  actual?: any
) {
  const categoria = String(
    body.categoria ??
    actual?.categoria ??
    "otro"
  ).trim();

  const categoria_id = String(
    body.categoria_id ??
    actual?.categoria_id ??
    ""
  ).trim();

  const categorias_ids = normalizarCategorias(
    body.categorias_ids ??
    actual?.categorias_ids ??
    []
  ).filter(item => item !== categoria_id);

  return {
    id: Number(id),

    codigo: String(
      body.codigo ?? actual?.codigo ?? ""
    ).trim(),

    nombre: String(
      body.nombre ?? actual?.nombre ?? ""
    ).trim(),

    descripcion: String(
      body.descripcion ?? actual?.descripcion ?? ""
    ).trim(),

    imagen:
      String(body.imagen ?? "").trim() ||
      String(body.foto ?? "").trim() ||
      String(body.image ?? "").trim() ||
      String(actual?.imagen ?? "").trim(),

    etiqueta: String(
      body.etiqueta ?? actual?.etiqueta ?? "Nuevo"
    ).trim(),

    precio: body.precio !== undefined
      ? Number(body.precio)
      : Number(actual?.precio ?? 0),

    categoria,
    categoria_id,
    categorias_ids,

    activo: body.activo !== undefined
      ? Boolean(body.activo)
      : (
          actual?.activo !== undefined
            ? Boolean(actual.activo)
            : true
        )
  };
}

router.get("/productos", async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM productos ORDER BY id DESC"
    );

    res.json(result.rows);

  } catch (error) {
    console.error("ERROR GET /productos:", error);

    res.status(500).json({
      ok: false,
      error: "Error obteniendo productos"
    });
  }
});

router.get("/productos/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM productos WHERE id = $1 LIMIT 1",
      [Number(req.params.id)]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        ok: false,
        error: "Producto no encontrado"
      });
    }

    return res.json(result.rows[0]);

  } catch (error) {
    console.error("ERROR GET /productos/:id:", error);

    return res.status(500).json({
      ok: false,
      error: "Error obteniendo producto"
    });
  }
});

async function crearProducto(req: any, res: any) {
  try {
    const max = await pool.query(
      "SELECT COALESCE(MAX(id), 0) AS max_id FROM productos"
    );

    const nuevo = normalizarProducto(
      req.body ?? {},
      Number(max.rows[0].max_id) + 1
    );

    if (!nuevo.nombre) {
      return res.status(400).json({
        ok: false,
        error: "Falta nombre"
      });
    }

    if (!Number.isFinite(nuevo.precio)) {
      return res.status(400).json({
        ok: false,
        error: "Precio inválido"
      });
    }

    await pool.query(
      `
      INSERT INTO productos
      (
        id,
        codigo,
        nombre,
        descripcion,
        imagen,
        etiqueta,
        precio,
        categoria,
        categoria_id,
        activo,
        categorias_ids
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
      )
      `,
      [
        nuevo.id,
        nuevo.codigo,
        nuevo.nombre,
        nuevo.descripcion,
        nuevo.imagen,
        nuevo.etiqueta,
        nuevo.precio,
        nuevo.categoria,
        nuevo.categoria_id,
        nuevo.activo,
        nuevo.categorias_ids
      ]
    );

    return res.json({
      ok: true,
      producto: nuevo
    });

  } catch (error) {
    console.error("ERROR CREANDO PRODUCTO:", error);

    return res.status(500).json({
      ok: false,
      error: "Error guardando producto"
    });
  }
}

async function actualizarProducto(req: any, res: any) {
  try {
    const id = Number(req.params.id);

    const actualResult = await pool.query(
      "SELECT * FROM productos WHERE id = $1 LIMIT 1",
      [id]
    );

    if (actualResult.rows.length === 0) {
      return res.status(404).json({
        ok: false,
        error: "Producto no encontrado"
      });
    }

    const actualizado = normalizarProducto(
      req.body ?? {},
      id,
      actualResult.rows[0]
    );

    if (!Number.isFinite(actualizado.precio)) {
      return res.status(400).json({
        ok: false,
        error: "Precio inválido"
      });
    }

    await pool.query(
      `
      UPDATE productos
      SET codigo = $1,
          nombre = $2,
          descripcion = $3,
          imagen = $4,
          etiqueta = $5,
          precio = $6,
          categoria = $7,
          categoria_id = $8,
          activo = $9,
          categorias_ids = $10
      WHERE id = $11
      `,
      [
        actualizado.codigo,
        actualizado.nombre,
        actualizado.descripcion,
        actualizado.imagen,
        actualizado.etiqueta,
        actualizado.precio,
        actualizado.categoria,
        actualizado.categoria_id,
        actualizado.activo,
        actualizado.categorias_ids,
        id
      ]
    );

    return res.json({
      ok: true,
      producto: actualizado
    });

  } catch (error) {
    console.error("ERROR ACTUALIZANDO PRODUCTO:", error);

    return res.status(500).json({
      ok: false,
      error: "Error actualizando producto"
    });
  }
}

async function eliminarProducto(req: any, res: any) {
  try {
    const result = await pool.query(
      "DELETE FROM productos WHERE id = $1",
      [Number(req.params.id)]
    );

    if ((result.rowCount ?? 0) === 0) {
      return res.status(404).json({
        ok: false,
        error: "Producto no encontrado"
      });
    }

    return res.json({ ok: true });

  } catch (error) {
    console.error("ERROR ELIMINANDO PRODUCTO:", error);

    return res.status(500).json({
      ok: false,
      error: "Error eliminando producto"
    });
  }
}

// RUTAS DE PRODUCTOS

router.post("/productos", async (req, res) => {
  if (!autenticado(req, res)) return;
  return crearProducto(req, res);
});

router.put("/productos/:id", async (req, res) => {
  if (!autenticado(req, res)) return;
  return actualizarProducto(req, res);
});

router.delete("/productos/:id", async (req, res) => {
  if (!autenticado(req, res)) return;
  return eliminarProducto(req, res);
});

// RUTAS ADMINISTRATIVAS

router.post("/admin/producto", async (req, res) => {
  if (!autenticado(req, res)) return;
  return crearProducto(req, res);
});

router.put("/admin/producto/:id", async (req, res) => {
  if (!autenticado(req, res)) return;
  return actualizarProducto(req, res);
});

router.delete("/admin/producto/:id", async (req, res) => {
  if (!autenticado(req, res)) return;
  return eliminarProducto(req, res);
});

// ASIGNAR VARIAS CATEGORIAS

router.put(
  "/admin/producto/:id/categorias",
  async (req, res) => {
    if (!autenticado(req, res)) return;

    try {
      const id = Number(req.params.id);

      if (!Array.isArray(req.body?.categorias_ids)) {
        return res.status(400).json({
          ok: false,
          error: "Lista de categorias inválida"
        });
      }

      const categorias_ids = normalizarCategorias(
        req.body.categorias_ids
      );

      const result = await pool.query(
        `
        UPDATE productos
        SET categorias_ids = array_remove(
          $1::TEXT[],
          categoria_id::TEXT
        )
        WHERE id = $2
        RETURNING *
        `,
        [categorias_ids, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          ok: false,
          error: "Producto no encontrado"
        });
      }

      return res.json({
        ok: true,
        producto: result.rows[0]
      });

    } catch (error) {
      console.error("ERROR ASIGNANDO CATEGORIAS:", error);

      return res.status(500).json({
        ok: false,
        error: "Error asignando categorias"
      });
    }
  }
);

export default router;
