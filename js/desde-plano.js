// Conexión con «Escáner a plano»: convierte lo que manda la herramienta de planos
// (estancias medidas, paquetes y partidas con su medición) en capítulos y partidas de un presupuesto.
// La herramienta de planos está en el mismo sitio web, así que comparten el almacenamiento del navegador.

export const CLAVE_PLANO = "abels:presupuestoDesdePlano";
const UDS = { "m²": "m²", "m2": "m²", "ml": "ml", "ud": "ud", "PA": "pa", "pa": "pa", "m³": "m³" };
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const fmt = n => r2(n).toLocaleString("es-ES", { maximumFractionDigits: 2 });

// ¿Es un envío válido de la herramienta de planos?
export function esEnvioPlano(d) {
  return !!(d && d.origen === "escaner-a-plano" && Array.isArray(d.capitulos));
}

// base: presupuesto vacío (el de «Nuevo presupuesto»), con número, fecha, condiciones…
export function presupuestoDesdePlano(d, base) {
  const p = JSON.parse(JSON.stringify(base));
  if (d.obra) p.obra.nombre = String(d.obra).slice(0, 140);
  if ([21, 10, 0].includes(Number(d.iva))) p.iva = Number(d.iva);
  p.capitulos = d.capitulos
    .map(c => ({
      nombre: String(c.nombre || "").slice(0, 140),
      partidas: (c.partidas || [])
        .filter(pa => Number(pa.cant) > 0)
        .map(pa => ({
          desc: String(pa.desc || "").slice(0, 300),
          ud: UDS[pa.ud] || "ud",
          cant: r2(pa.cant),
          coste: "",
          precio: Number(pa.precio) > 0 ? r2(pa.precio) : ""
        }))
    }))
    .filter(c => c.partidas.length);
  if (!p.capitulos.length) p.capitulos = [{ nombre: "", partidas: [{ desc: "", ud: "m²", cant: 1, coste: "", precio: "" }] }];

  // Mediciones del plano: quedan en las notas internas (no salen en el PDF del cliente)
  const med = (d.mediciones || []).map(m =>
    `• ${m.estancia}: ${fmt(m.area)} m² de suelo · ${fmt(m.m2Paredes)} m² de paredes · ${fmt(m.perimetro)} ml de perímetro${m.altura ? ` · altura ${fmt(m.altura)} m` : ""}`);
  const cab = `📐 Importado de «Escáner a plano» el ${d.fecha ? new Date(d.fecha).toLocaleDateString("es-ES") : new Date().toLocaleDateString("es-ES")}` +
    (d.superficieTotal ? ` · superficie total ${fmt(d.superficieTotal)} m²` : "") + ".";
  p.notasInternas = [cab, med.length ? "Mediciones del plano:\n" + med.join("\n") : "", base.notasInternas || ""].filter(Boolean).join("\n\n");
  p.desdePlano = { fecha: d.fecha || new Date().toISOString(), superficie: r2(d.superficieTotal), estancias: (d.mediciones || []).length };
  return p;
}

// Lee (y borra) el envío pendiente que dejó la herramienta de planos en este navegador
export function recogerEnvioPendiente() {
  try {
    const t = localStorage.getItem(CLAVE_PLANO);
    if (!t) return null;
    localStorage.removeItem(CLAVE_PLANO);
    const d = JSON.parse(t);
    return esEnvioPlano(d) ? d : null;
  } catch { return null; }
}
