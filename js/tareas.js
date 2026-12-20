// Tablero de tareas: utilidades sin Firebase (se pueden probar aparte).

export const ESTADOS = [
  { id: "pendiente", nombre: "Pendiente", icono: "🟠" },
  { id: "en_curso", nombre: "En proceso", icono: "🔵" },
  { id: "hecho", nombre: "Realizado", icono: "🟢" }
];
export const PRIORIDADES = [
  { id: "normal", nombre: "Normal", icono: "🟢" },
  { id: "urgente", nombre: "Urgente", icono: "🔴" }
];
export const nombreEstado = id => { const e = ESTADOS.find(x => x.id === (id || "pendiente")); return e ? `${e.icono} ${e.nombre}` : id; };
export const nombrePrioridad = id => { const p = PRIORIDADES.find(x => x.id === (id || "normal")); return p ? `${p.icono} ${p.nombre}` : id; };

// ---------- Responsable: una persona o un departamento ----------
// Tareas antiguas solo tienen asignadoA (persona)
export function responsableDe(t) {
  if (t.responsableTipo) return { tipo: t.responsableTipo, id: t.responsableId || "", nombre: t.responsableNombre || "" };
  return t.asignadoA ? { tipo: "persona", id: t.asignadoA, nombre: t.asignadoNombre || "" } : null;
}
// Personas (uid) que reciben los avisos de la tarea. para: "responsable" | "creador"
export function destinatarios(t, para, departamentos = []) {
  if (para === "creador") return t.creadoPor ? [t.creadoPor] : [];
  const r = responsableDe(t);
  if (!r) return t.creadoPor ? [t.creadoPor] : [];
  if (r.tipo === "persona") return [r.id];
  const d = departamentos.find(x => x.id === r.id);
  const m = (d && d.miembros) || [];
  return m.length ? m : (t.creadoPor ? [t.creadoPor] : []);
}
export const esResponsable = (t, uid, departamentos = []) => {
  const r = responsableDe(t);
  if (!r) return false;
  if (r.tipo === "persona") return r.id === uid;
  const d = departamentos.find(x => x.id === r.id);
  return !!(d && (d.miembros || []).includes(uid));
};
export const DEPARTAMENTOS_INICIALES = [
  { id: "oficina", nombre: "Oficina", miembros: [] },
  { id: "almacen", nombre: "Almacén", miembros: [] },
  { id: "encargados", nombre: "Encargados", miembros: [] }
];

// Recordatorios que le toca ver ahora a una persona (ya ha llegado su hora y no los ha cerrado)
export function recordatoriosPendientes(tareas, uid, departamentos, ahora) {
  const out = [];
  tareas.forEach(t => {
    if (t.estado === "hecho") return;
    (t.recordatorios || []).forEach(r => {
      if (!r.cuando || r.cuando > ahora) return;
      if ((r.vistoPor || []).includes(uid)) return;
      if (!destinatarios(t, r.para, departamentos).includes(uid)) return;
      out.push({ t, r });
    });
  });
  return out.sort((a, b) => a.r.cuando.localeCompare(b.r.cuando));
}
// Tareas nuevas para una persona que aún no ha visto (creadas por otro)
export const tareasNuevasPara = (tareas, uid, departamentos) => tareas.filter(t =>
  Array.isArray(t.vistaPor) && t.estado !== "hecho" && t.creadoPor !== uid && !t.vistaPor.includes(uid) && destinatarios(t, "responsable", departamentos).includes(uid));

// "2026-12-18T07:30" → "18/12 a las 07:30"
export function textoRecordatorio(cuando) {
  if (!cuando) return "";
  const [f, h] = cuando.split("T");
  const [y, m, d] = f.split("-");
  return `${d}/${m}${y !== String(new Date().getFullYear()) ? "/" + y : ""} a las ${h || "08:00"}`;
}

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

// Tareas abiertas de una persona (para el aviso del inicio), también las de sus departamentos
export function resumenPersona(tareas, uid, hoy, departamentos = []) {
  const mias = tareas.filter(t => esResponsable(t, uid, departamentos) && t.estado !== "hecho");
  return {
    abiertas: mias.length,
    vencidas: mias.filter(t => estadoFecha(t, hoy) === "tarde").length,
    hoy: mias.filter(t => estadoFecha(t, hoy) === "hoy").length
  };
}
