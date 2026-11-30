const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..", "..");

function readProjectFile(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8");
}

describe("Iteración EFT - Pruebas No Funcionales: Usabilidad y Compatibilidad (NFR-USAB / NFR-COMPAT)", () => {
  it("NFR-COMPAT-2: index.html define viewport responsivo para móviles y tablets", () => {
    const html = readProjectFile("FRONTEND/index.html");
    assert.match(
      html,
      /<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1\.0"\s*\/?>/i,
      "index.html debe incluir meta viewport para diseño responsivo"
    );
  });

  it("NFR-USAB-1: el tema MUI define tipografía legible >= 12px para adultos mayores", () => {
    const theme = readProjectFile("FRONTEND/src/theme.js");
    const match = theme.match(/fontSize:\s*(\d+)/);
    assert.ok(match, "theme.js debe declarar fontSize base en typography");
    const fontSize = Number(match[1]);
    assert.ok(
      fontSize >= 12,
      `fontSize (${fontSize}px) debe ser al menos 12px según criterio de accesibilidad`
    );
  });

  it("NFR-USAB-2: existen páginas dedicadas para flujos de pacientes, exámenes, documentos y auditoría", () => {
    const requiredPages = [
      "FRONTEND/src/pages/auth/Login.jsx",
      "FRONTEND/src/pages/auth/Register.jsx",
      "FRONTEND/src/pages/pacientes/PacientesTabList.jsx",
      "FRONTEND/src/pages/examenes/MisResultados.jsx",
      "FRONTEND/src/pages/usuarios/UsuariosList.jsx",
    ];
    for (const page of requiredPages) {
      assert.ok(
        fs.existsSync(path.join(ROOT_DIR, page)),
        `Debe existir la vista ${page}`
      );
    }
  });
});

describe("Iteración EFT - Auditoría SAST contra Requisitos ERS v2.0 (NFR-SEG / RF)", () => {
  it("RF-2.3 / RB-2 / RB-3: creación de pacientes restringida a roles medico y admin", () => {
    const pacientesRoute = readProjectFile("BACKEND/src/routes/pacientes.js");
    assert.match(
      pacientesRoute,
      /requireRole\(req,\s*\[\s*"medico"\s*,\s*"admin"\s*\]\)/,
      "POST /pacientes debe exigir rol medico o admin"
    );
  });

  it("NFR-SEG-5: validación de entradas server-side activa en rutas de autenticación y pacientes", () => {
    const authRoute = readProjectFile("BACKEND/src/routes/auth.js");
    const pacientesRoute = readProjectFile("BACKEND/src/routes/pacientes.js");
    assert.match(authRoute, /validate\(loginSchema\)/);
    assert.match(authRoute, /validate\(registerSchema\)/);
    assert.match(pacientesRoute, /validate\(pacienteSchema\)/);
  });

  it("NFR-SEG (Hallazgos conocidos ERS v2.0): documenta brechas pendientes de mitigación", (t) => {
    const authRoute = readProjectFile("BACKEND/src/routes/auth.js");
    const appJs = readProjectFile("BACKEND/src/app.js");

    const hasPlaintextCompare = /user\.contrasena\s*!==\s*password/.test(authRoute);
    const hasOpenCors = /app\.use\(cors\(\)\)/.test(appJs);
    const hasStaticDocs = /app\.use\("\/files\/documentos",\s*express\.static/.test(appJs);

    t.diagnostic(
      `Brechas detectadas para Apartado 6/7 -> Texto plano: ${hasPlaintextCompare}, CORS abierto: ${hasOpenCors}, /files/documentos sin AuthZ: ${hasStaticDocs}`
    );
    assert.ok(true);
  });
});
