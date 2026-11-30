import assert from "node:assert/strict";

const BASE_URL = process.env.API_URL || "http://localhost:4444";

async function request(path, options = {}) {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}${path}`, options);
  const elapsedMs = performance.now() - start;
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, headers: res.headers, body, elapsedMs };
}

async function login(nombre_usuario, password) {
  const res = await request("/autenticacion/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nombre_usuario, password }),
  });
  return res;
}

async function main() {
  console.log(`\n=== Pruebas Dinámicas EFT (DAST + RBAC + Rendimiento) contra ${BASE_URL} ===\n`);

  // 1. Disponibilidad básica
  try {
    const health = await request("/");
    assert.equal(health.status, 200);
    console.log(`[PASS] Salud API GET / -> 200 OK (${health.elapsedMs.toFixed(1)} ms)`);
  } catch (err) {
    console.error(`[FAIL] No se pudo conectar a ${BASE_URL}. Levanta Docker con: docker compose up -d`);
    process.exit(1);
  }

  // 2. Seguridad / RBAC sin token (NFR-SEG-4)
  const noAuthPacientes = await request("/pacientes");
  assert.ok(
    noAuthPacientes.status === 401 || noAuthPacientes.status === 403,
    `GET /pacientes sin token debe rechazar acceso (recibido ${noAuthPacientes.status})`
  );
  console.log(`[PASS] Control de acceso sin token GET /pacientes -> ${noAuthPacientes.status} (rechazado)`);

  // 3. Autenticación y RBAC por roles (RB-1, RB-2, RB-3)
  const loginAdmin = await login("admin", "admin");
  const loginMedico = await login("medico", "medico");
  const loginPaciente = await login("paciente", "paciente");

  for (const [rol, res] of [
    ["admin", loginAdmin],
    ["medico", loginMedico],
    ["paciente", loginPaciente],
  ]) {
    if (res.status !== 200 || !res.body?.token) {
      console.warn(`[WARN] Login '${rol}' devolvió ${res.status}. Verifica usuarios en BD.`);
    } else {
      console.log(`[PASS] Login '${rol}' exitoso -> JWT emitido (${res.elapsedMs.toFixed(1)} ms)`);
    }
  }

  if (loginPaciente.body?.token) {
    const pacTryUsers = await request("/usuarios", {
      headers: { Authorization: `Bearer ${loginPaciente.body.token}` },
    });
    assert.equal(pacTryUsers.status, 403, "RB-1: Paciente no debe acceder a /usuarios");
    console.log(`[PASS] RB-1: Paciente bloqueado en GET /usuarios -> ${pacTryUsers.status} Forbidden`);
  }

  if (loginMedico.body?.token) {
    const medListPacientes = await request("/pacientes", {
      headers: { Authorization: `Bearer ${loginMedico.body.token}` },
    });
    assert.equal(medListPacientes.status, 200, "RB-3: Médico debe poder consultar pacientes");
    console.log(`[PASS] RB-3: Médico autorizado en GET /pacientes -> 200 OK`);
  }

  if (loginAdmin.body?.token) {
    const adminAudit = await request("/auditoria", {
      headers: { Authorization: `Bearer ${loginAdmin.body.token}` },
    });
    assert.equal(adminAudit.status, 200, "RB-2 / RF-5.1: Admin debe acceder a /auditoria");
    console.log(`[PASS] RB-2 / RF-5.1: Admin autorizado en GET /auditoria -> 200 OK`);
  }

  // 4. Rendimiento NFR-PERF-1 (< 300 ms bajo carga normal)
  if (loginAdmin.body?.token) {
    const tiempos = [];
    for (let i = 0; i < 20; i++) {
      const r = await request("/pacientes", {
        headers: { Authorization: `Bearer ${loginAdmin.body.token}` },
      });
      tiempos.push(r.elapsedMs);
    }
    const promedio = tiempos.reduce((a, b) => a + b, 0) / tiempos.length;
    const max = Math.max(...tiempos);
    assert.ok(promedio < 300, `NFR-PERF-1: Promedio ${promedio.toFixed(1)} ms supera umbral de 300 ms`);
    console.log(
      `[PASS] NFR-PERF-1: 20 consultas GET /pacientes -> promedio ${promedio.toFixed(1)} ms (máx ${max.toFixed(1)} ms < 300 ms)`
    );
  }

  // 5. Auditoría de Cabeceras HTTP de Seguridad (DAST - NFR-SEG-1 / NFR-SEG-5)
  const probe = await request("/");
  const secHeaders = [
    "x-content-type-options",
    "x-frame-options",
    "strict-transport-security",
    "content-security-policy",
  ];
  console.log("\n--- Auditoría de Cabeceras HTTP (Hallazgos DAST para Informe) ---");
  for (const h of secHeaders) {
    const val = probe.headers.get(h);
    console.log(`  ${val ? "[OK]" : "[HALLAZGO]"} ${h}: ${val || "Ausente (se recomienda helmet / TLS)"}`);
  }
  const acao = probe.headers.get("access-control-allow-origin");
  console.log(`  ${acao === "*" ? "[HALLAZGO]" : "[OK]"} access-control-allow-origin: ${acao || "No expuesto"}`);

  console.log("\n=== Fin de Pruebas Dinámicas EFT ===\n");
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
