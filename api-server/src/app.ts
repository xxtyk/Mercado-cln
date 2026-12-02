import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import router from "./routes/index.js";
import vendedores from "./routes/vendedores.js";
import pool from "./db.js";

const app = express();

// rutas de sistema
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "../public");

// middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 🔥 SERVIR IMÁGENES SUBIDAS
app.use("/api/uploads", express.static(path.join(process.cwd(), "uploads")));

// 🔥 ADMIN
app.get("/admin", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
});

app.get("/admin.html", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
});

// 👥 GUARDAR VISITA
app.post("/api/visita", async (_req, res) => {
  try {

    await pool.query(`
      CREATE TABLE IF NOT EXISTS visitas (
        id SERIAL PRIMARY KEY,
        creado TIMESTAMP DEFAULT (NOW() AT TIME ZONE 'America/Mazatlan')
      )
    `);

    await pool.query(`
      INSERT INTO visitas (creado)
      VALUES (NOW() AT TIME ZONE 'America/Mazatlan')
    `);

    res.json({ ok: true });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      ok: false
    });

  }
});

// 👥 VISITAS DE HOY
app.get("/api/visitas-hoy", async (_req, res) => {

  try {

    const result = await pool.query(`
      SELECT COUNT(*) AS total
      FROM visitas
      WHERE DATE(creado AT TIME ZONE 'America/Mazatlan') =
            DATE(NOW() AT TIME ZONE 'America/Mazatlan')
    `);

    res.json({
      total: result.rows[0].total
    });

  } catch (err) {

    console.log(err);

    res.json({
      total: 0
    });

  }

});

// 🔥 API
app.use("/api", router);
app.use("/api", vendedores);

// 🔥 SITEMAP AUTOMÁTICO PARA GOOGLE
app.get("/sitemap.xml", async (_req, res) => {
  try {

    const resultado = await pool.query(`
      SELECT id
      FROM productos
      WHERE activo = TRUE
      ORDER BY id
    `);

    const BASE = "https://mercadoenlineaculiacan.com.mx";

    const urls = [
      `${BASE}/`,
      ...resultado.rows.map(
        (producto) =>
          `${BASE}/producto.html?id=${encodeURIComponent(producto.id)}`
      )
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url>
    <loc>${url}</loc>
  </url>`).join("\n")}
</urlset>`;

    res.set("Cache-Control", "no-cache");
    res.type("application/xml");
    res.send(xml);

  } catch (error) {

    console.error("ERROR GENERANDO SITEMAP:", error);

    res.status(500).send("Error generando sitemap");

  }
});

// 🔥 ARCHIVOS PÚBLICOS (CATÁLOGO)
app.use(express.static(PUBLIC_DIR));

// 🔥 FALLBACK (para que siempre cargue index.html)
app.get("*", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

export default app;
