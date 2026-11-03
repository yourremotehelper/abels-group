// Calendario de obra (diagrama de Gantt): fases con duración en días laborables que se encadenan.
// Si una fase debía estar terminada y no llega al 100 %, se alarga desde hoy con lo que le falta
// y todas las siguientes se desplazan solas. Sin dependencias de Firebase (se puede probar aparte).

const DIA = 86400000;
const aFecha = s => new Date(s + "T12:00:00");
const aTexto = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const num = v => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? 0 : Number(v));
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const sumarDias = (s, n) => { const d = aFecha(s); d.setDate(d.getDate() + n); return aTexto(d); };
export const esLaborable = (s, festivos = {}) => { const w = aFecha(s).getDay(); return w !== 0 && w !== 6 && !festivos[s]; };
export function siguienteLaborable(s, festivos = {}) {
  let d = s, guard = 0;
  while (!esLaborable(d, festivos) && guard++ < 60) d = sumarDias(d, 1);
  return d;
}
// Fecha a la que se llega contando n días laborables más (n = 0 → el mismo día si es laborable)
export function sumarLaborables(s, n, festivos = {}) {
  let d = siguienteLaborable(s, festivos);
  for (let i = 0; i < n; i++) d = siguienteLaborable(sumarDias(d, 1), festivos);
  return d;
}
// Días laborables entre a (excluido) y b (incluido)
export function laborablesEntre(a, b, festivos = {}) {
  let n = 0, d = a, guard = 0;
  while (d < b && guard++ < 2000) { d = sumarDias(d, 1); if (esLaborable(d, festivos)) n++; }
  return n;
}
export const fechaCorta = s => { if (!s) return ""; const d = aFecha(s); return `${d.getDate()} ${MESES[d.getMonth()]}`; };

/**
 * g: gestión de la obra { fechaInicio, fechaFinPrevista, fases: [{ nombre, avance, dias, conAnterior }] }
 * Devuelve { vacio, fases: [{ ..., inicio, fin, inicioPlan, finPlan, estado, retrasada, desplazada }], inicio, fin, finPlan, retraso }
 */
export function calcularCalendario(g, hoy, festivos = {}) {
  const fases = (g && g.fases) || [];
  const conDias = fases.filter(f => num(f.dias) > 0);
  if (!g || !g.fechaInicio || !conDias.length) return { vacio: true, fases: [], sinDias: fases.filter(f => !(num(f.dias) > 0)).length };
  const res = [];
  let grupoIni = null, grupoFin = null, grupoIniP = null, grupoFinP = null, primera = true;
  fases.forEach((f, i) => {
    const d = Math.max(1, Math.round(num(f.dias)));
    if (!(num(f.dias) > 0)) { res.push({ ...f, i, sinDias: true }); return; }
    let inicio, inicioPlan;
    if (f.conAnterior && !primera) { inicio = grupoIni; inicioPlan = grupoIniP; }
    else {
      inicio = primera ? siguienteLaborable(g.fechaInicio, festivos) : siguienteLaborable(sumarDias(grupoFin, 1), festivos);
      inicioPlan = primera ? inicio : siguienteLaborable(sumarDias(grupoFinP, 1), festivos);
      grupoIni = inicio; grupoIniP = inicioPlan; grupoFin = null; grupoFinP = null;
    }
    primera = false;
    const avance = Math.min(100, Math.max(0, num(f.avance)));
    const finPlan = sumarLaborables(inicioPlan, d - 1, festivos);
    let fin = sumarLaborables(inicio, d - 1, festivos), estado, retrasada = false;
    if (avance >= 100) estado = "hecha";
    else if (fin < hoy) {
      // Debía estar terminada: lo que le falta se cuenta desde hoy
      const falta = Math.max(1, Math.ceil(d * (1 - avance / 100)));
      fin = sumarLaborables(hoy, falta - 1, festivos);
      estado = "retrasada"; retrasada = true;
    } else estado = inicio <= hoy ? "enCurso" : "pendiente";
    const x = { ...f, i, dias: d, avance, inicio, fin, inicioPlan, finPlan, estado, retrasada, desplazada: inicio > inicioPlan };
    res.push(x);
    grupoFin = !grupoFin || fin > grupoFin ? fin : grupoFin;
    grupoFinP = !grupoFinP || finPlan > grupoFinP ? finPlan : grupoFinP;
  });
  const validas = res.filter(x => !x.sinDias);
  const inicio = validas.reduce((m, x) => (x.inicio < m ? x.inicio : m), validas[0].inicio);
  const fin = validas.reduce((m, x) => (x.fin > m ? x.fin : m), validas[0].fin);
  const finPlan = validas.reduce((m, x) => (x.finPlan > m ? x.finPlan : m), validas[0].finPlan);
  const comprometido = g.fechaFinPrevista || "";
  const retraso = comprometido && fin > comprometido ? laborablesEntre(comprometido, fin, festivos) : 0;
  return { vacio: false, fases: res, inicio, fin, finPlan, comprometido, retraso, sinDias: res.filter(x => x.sinDias).length };
}

// Reparte un total de días laborables entre las fases según su importe (o a partes iguales)
export function repartirDias(fases, total) {
  const pesos = fases.map(f => num(f.importe));
  const suma = pesos.reduce((s, v) => s + v, 0);
  return fases.map((f, i) => Math.max(1, Math.round(suma ? total * pesos[i] / suma : total / fases.length)));
}

// ---------- Dibujo del Gantt en HTML ----------
export const GANTT_CSS = `
  .gantt { --dia: 22px; position: relative; overflow-x: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
  .gantt-in { position: relative; min-width: 100%; }
  .g-fila { display: flex; min-height: 40px; border-bottom: 1px solid #F0EDE8; }
  .g-fila:last-child { border-bottom: none; }
  .g-et { position: sticky; left: 0; z-index: 3; flex: 0 0 190px; width: 190px; padding: 6px 10px; background: var(--surface); border-right: 1px solid var(--border); font-size: 13px; line-height: 1.25; box-sizing: border-box; }
  .g-et b { font-weight: 600; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .g-et small { color: var(--text-muted); font-size: 11px; }
  .g-et small.mal { color: var(--danger); font-weight: 600; }
  .g-pista { position: relative; flex: 0 0 auto; }
  .g-cab .g-et { font-size: 11px; color: var(--text-muted); display: flex; align-items: flex-end; }
  .g-cab { min-height: 42px; background: #FBFAF8; }
  .g-mes { position: absolute; top: 4px; font-size: 11px; font-weight: 700; color: var(--text-secondary); white-space: nowrap; padding-left: 4px; border-left: 1px solid var(--border); }
  .g-sem { position: absolute; bottom: 4px; font-size: 10px; color: var(--text-muted); padding-left: 3px; border-left: 1px solid #E8E4DD; height: 14px; }
  .g-libre { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, #F3F1EC 0 4px, #FAF9F6 4px 8px); }
  .g-hoy { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--accent); z-index: 2; }
  .g-hoy span { position: absolute; top: 2px; left: 4px; font-size: 10px; font-weight: 700; color: var(--accent); background: var(--surface); padding: 0 3px; border-radius: 3px; }
  .g-limite { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px dashed var(--danger); z-index: 2; }
  .g-limite span { position: absolute; top: 18px; left: 4px; font-size: 10px; font-weight: 700; color: var(--danger); background: var(--surface); padding: 0 3px; white-space: nowrap; border-radius: 3px; }
  .g-barra { position: absolute; top: 9px; height: 22px; border-radius: 6px; background: #CFE0F5; overflow: hidden; z-index: 1; box-sizing: border-box; border: 1px solid #9DBCE3; cursor: default; }
  .g-barra > i { position: absolute; left: 0; top: 0; bottom: 0; background: #4A7CC2; }
  .g-barra > em { position: relative; z-index: 1; font-style: normal; font-size: 11px; font-weight: 700; color: #123; padding: 0 6px; line-height: 20px; white-space: nowrap; }
  .g-barra.hecha { background: #DCEBCB; border-color: #A9CB84; } .g-barra.hecha > i { background: var(--success); }
  .g-barra.retrasada { background: #F8D9D6; border-color: #E29A93; } .g-barra.retrasada > i { background: var(--danger); }
  .g-barra.enCurso { background: #FBE6C8; border-color: #EDBB70; } .g-barra.enCurso > i { background: #D98A10; }
  .g-fantasma { position: absolute; top: 7px; height: 26px; border: 1.5px dashed #B9B5AD; border-radius: 7px; z-index: 0; box-sizing: border-box; }
  .g-leyenda { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--text-secondary); margin-top: 8px; }
  .g-leyenda i { display: inline-block; width: 14px; height: 10px; border-radius: 3px; vertical-align: -1px; margin-right: 4px; }
  @media (max-width: 600px) { .gantt { --dia: 16px; } .g-et { flex-basis: 120px; width: 120px; } }
`;

/**
 * filas: [{ etiqueta, sub, subMal, barras: [{ ini, fin, avance, estado, texto, titulo, iniPlan, finPlan }], datos }]
 * op: { hoy, festivos, limite (fecha comprometida), pxDia }
 */
export function ganttHTML(filas, op = {}) {
  const festivos = op.festivos || {};
  const todas = filas.flatMap(f => f.barras);
  if (!todas.length) return "";
  let desde = todas.reduce((m, b) => [b.ini, b.iniPlan].filter(Boolean).reduce((mm, x) => (x < mm ? x : mm), m), todas[0].ini);
  let hasta = todas.reduce((m, b) => [b.fin, b.finPlan].filter(Boolean).reduce((mm, x) => (x > mm ? x : mm), m), todas[0].fin);
  if (op.hoy && op.hoy < desde) desde = op.hoy;
  if (op.hoy && op.hoy > hasta) hasta = op.hoy;
  if (op.limite && op.limite > hasta) hasta = op.limite;
  // Empieza en lunes (una semana antes si hoy cae al principio) y deja unos días de margen al final
  if (op.hoy && op.hoy <= sumarDias(desde, 2)) desde = sumarDias(desde, -7);
  while (aFecha(desde).getDay() !== 1) desde = sumarDias(desde, -1);
  hasta = sumarDias(hasta, 4);
  const nDias = Math.round((aFecha(hasta) - aFecha(desde)) / DIA) + 1;
  const pos = s => Math.round((aFecha(s) - aFecha(desde)) / DIA);
  const ancho = `calc(var(--dia) * ${nDias})`;
  const x = n => `calc(var(--dia) * ${n})`;

  let fondo = "", cab = "";
  for (let i = 0; i < nDias; i++) {
    const s = sumarDias(desde, i), d = aFecha(s);
    if (!esLaborable(s, festivos)) fondo += `<div class="g-libre" style="left:${x(i)};width:var(--dia);" title="${festivos[s] ? festivos[s] : "Fin de semana"}"></div>`;
    if (d.getDate() === 1 || i === 0) cab += `<div class="g-mes" style="left:${x(i)};">${MESES[d.getMonth()]} ${d.getFullYear()}</div>`;
    if (d.getDay() === 1) cab += `<div class="g-sem" style="left:${x(i)};">${d.getDate()}</div>`;
  }
  const lineas = (conTexto) => (op.hoy ? `<div class="g-hoy" style="left:calc(${x(pos(op.hoy))} + var(--dia) / 2);">${conTexto ? "<span>hoy</span>" : ""}</div>` : "") +
    (op.limite ? `<div class="g-limite" style="left:${x(pos(op.limite) + 1)};">${conTexto ? "<span>fin comprometido</span>" : ""}</div>` : "");

  const fila = f => {
    const barras = f.barras.map(b => {
      const fantasma = b.iniPlan && b.finPlan && (b.iniPlan !== b.ini || b.finPlan !== b.fin)
        ? `<div class="g-fantasma" style="left:${x(pos(b.iniPlan))};width:${x(pos(b.finPlan) - pos(b.iniPlan) + 1)};" title="Lo previsto al principio: ${fechaCorta(b.iniPlan)} – ${fechaCorta(b.finPlan)}"></div>` : "";
      return fantasma + `<div class="g-barra ${b.estado || ""}" style="left:${x(pos(b.ini))};width:${x(pos(b.fin) - pos(b.ini) + 1)};" title="${b.titulo || ""}">
        <i style="width:${Math.min(100, Math.max(0, b.avance || 0))}%"></i><em>${b.texto || ""}</em></div>`;
    }).join("");
    return `<div class="g-fila" ${f.datos ? `data-fila="${f.datos}"` : ""} ${f.datos ? 'style="cursor:pointer;"' : ""}>
      <div class="g-et"><b title="${f.etiqueta}">${f.etiqueta}</b>${f.sub ? `<small class="${f.subMal ? "mal" : ""}">${f.sub}</small>` : ""}</div>
      <div class="g-pista" style="width:${ancho};">${fondo}${barras}${lineas(false)}</div>
    </div>`;
  };
  return `<div class="gantt" ${op.pxDia ? `style="--dia:${op.pxDia}px;"` : ""}><div class="gantt-in">
      <div class="g-fila g-cab"><div class="g-et">${op.cabecera || "Fase"}</div><div class="g-pista" style="width:${ancho};">${fondo}${cab}${lineas(true)}</div></div>
      ${filas.map(fila).join("")}
    </div></div>
    <div class="g-leyenda">
      <span><i style="background:#4A7CC2;"></i>pendiente</span><span><i style="background:#D98A10;"></i>en curso</span>
      <span><i style="background:var(--success);"></i>terminada</span><span><i style="background:var(--danger);"></i>retrasada</span>
      <span><i style="border:1.5px dashed #B9B5AD;background:none;"></i>lo previsto al principio</span>
      <span><i style="background:repeating-linear-gradient(135deg,#E8E5DF 0 3px,#FAF9F6 3px 6px);"></i>fin de semana o festivo</span>
    </div>`;
}

// Filas del Gantt de una obra (una por fase)
export function filasDeObra(cal) {
  return cal.fases.filter(f => !f.sinDias).map(f => ({
    etiqueta: escHTML(f.nombre || `Fase ${f.i + 1}`),
    sub: `${fechaCorta(f.inicio)} – ${fechaCorta(f.fin)} · ${f.dias} d${f.retrasada ? " · retrasada" : f.desplazada ? " · desplazada" : ""}`,
    subMal: f.retrasada || f.desplazada,
    barras: [{ ini: f.inicio, fin: f.fin, iniPlan: f.inicioPlan, finPlan: f.finPlan, avance: f.avance, estado: f.estado,
      texto: `${Math.round(f.avance)} %`, titulo: `${escHTML(f.nombre || "")}: ${fechaCorta(f.inicio)} – ${fechaCorta(f.fin)} · ${Math.round(f.avance)} % hecho` }]
  }));
}

const escHTML = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
