// Tablero de tareas: utilidades sin Firebase (se pueden probar aparte).

export const ESTADOS = [
  { id: "pendiente", nombre: "Por hacer", icono: "📌" },
  { id: "en_curso", nombre: "En curso", icono: "⏳" },
  { id: "hecho", nombre: "Hecho", icono: "✅" }
];

// "tarde" si la fecha límite ya pasó, "hoy" si es hoy, "" en otro caso (o si ya está hecha)
export function estadoFecha(t, hoy) {
  if (!t.fechaLimite || t.estado === "hecho") return "";
  if (t.fechaLimite < hoy) return "tarde";
  if (t.fechaLimite === hoy) return "hoy";
  return "";
}

// Orden dentro de cada columna:
// por hacer / en curso → urgentes primero, luego por fecha límite (las que no tienen, al final), luego las más antiguas
// hecho → las últimas terminadas arriba
export function ordenarColumna(lista, estado) {
  const fc = t => t.fechaCreacion || "";
  if (estado === "hecho") return lista.slice().sort((a, b) => (b.hechoEn || "").localeCompare(a.hechoEn || "") || fc(b).localeCompare(fc(a)));
  return lista.slice().sort((a, b) =>
    (b.prioridad === "urgente") - (a.prioridad === "urgente") ||
    (a.fechaLimite || "9999").localeCompare(b.fechaLimite || "9999") ||
    fc(a).localeCompare(fc(b)));
}

export function iniciales(nombre) {
  const p = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
// "2026-12-04" → "4 dic"; con hora: "4 dic, 10:32". Si no es de este año, añade el año.
export function fechaBonita(valor, conHora = false) {
  if (!valor) return "";
  const s = String(valor);
  let d;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, dd] = s.split("-").map(Number); d = new Date(y, m - 1, dd); conHora = false; }
  else d = new Date(s);
  if (isNaN(d)) return "";
  let txt = `${d.getDate()} ${MESES[d.getMonth()]}`;
  if (d.getFullYear() !== new Date().getFullYear()) txt += ` ${d.getFullYear()}`;
  if (conHora) txt += `, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return txt;
}

const normal = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Filtros: persona (uid, "__nadie" o ""), obra (id, "__ninguna" o ""), texto
export function coincide(t, { persona, obra, texto }) {
  if (persona === "__nadie") { if (t.asignadoA) return false; }
  else if (persona && t.asignadoA !== persona) return false;
  if (obra === "__ninguna") { if (t.obraId) return false; }
  else if (obra && t.obraId !== obra) return false;
  if (texto) {
    const q = normal(texto).trim();
    const donde = normal([t.titulo, t.descripcion, t.obraNombre, t.asignadoNombre].join(" "));
    if (q && !q.split(/\s+/).every(p => donde.includes(p))) return false;
  }
  return true;
}

// Tareas abiertas de una persona (para el aviso del inicio)
export function resumenPersona(tareas, uid, hoy) {
  const mias = tareas.filter(t => t.asignadoA === uid && t.estado !== "hecho");
  return {
    abiertas: mias.length,
    vencidas: mias.filter(t => estadoFecha(t, hoy) === "tarde").length,
    hoy: mias.filter(t => estadoFecha(t, hoy) === "hoy").length
  };
}
