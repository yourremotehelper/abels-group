// Intérprete de instrucciones en español para crear tareas (escritas o dictadas).
// No usa servicios externos: reglas sencillas. Todo lo que saca se puede corregir a mano.
//
// interpretar(texto, { hoy: "2026-12-14", obras: [{id,nombre,direccion}], personas: [{id,nombre,alias?}],
//                      departamentos: [{id,nombre}] })
// → { titulo, fechaLimite, obraId, responsable: {tipo:"persona"|"departamento", id, nombre} | null,
//     prioridad, estado, recordatorios: [{cuando:"YYYY-MM-DDTHH:MM", para:"responsable"|"creador"}], detectado: [...] }

const sinTildes = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const pad = n => String(n).padStart(2, "0");
const aTexto = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const aFecha = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const sumar = (s, n) => { const d = aFecha(s); d.setDate(d.getDate() + n); return aTexto(d); };

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NUMEROS = { una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };

// ---------- Fechas ----------
// Busca una fecha en el texto (ya sin tildes). Devuelve { fecha, trozo } o null.
export function buscarFecha(t, hoy) {
  let m;
  if ((m = t.match(/\bpasado manana\b/))) return { fecha: sumar(hoy, 2), trozo: m[0] };
  if ((m = t.match(/\b(?:para |de )?manana\b(?! por la| a las)/)) || (m = t.match(/\bmanana\b/))) return { fecha: sumar(hoy, 1), trozo: m[0] };
  if ((m = t.match(/\b(?:para |de )?hoy\b/))) return { fecha: hoy, trozo: m[0] };
  if ((m = t.match(/\bdentro de (\d+|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (dias?|semanas?)\b/))) {
    const n = NUMEROS[m[1]] || Number(m[1]);
    return { fecha: sumar(hoy, m[2].startsWith("semana") ? n * 7 : n), trozo: m[0] };
  }
  if ((m = t.match(/\b(?:la )?semana que viene\b|\bla proxima semana\b/))) {
    const w = aFecha(hoy).getDay();
    return { fecha: sumar(hoy, ((8 - w) % 7) || 7), trozo: m[0] };   // el lunes siguiente
  }
  // 18/12, 18-12-2026
  if ((m = t.match(/\b(?:el |para el |dia )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/))) {
    let y = m[3] ? Number(m[3]) : Number(hoy.slice(0, 4));
    if (y < 100) y += 2000;
    let f = `${y}-${pad(m[2])}-${pad(m[1])}`;
    if (!m[3] && f < hoy) f = `${y + 1}-${pad(m[2])}-${pad(m[1])}`;
    return { fecha: f, trozo: m[0] };
  }
  // "el 18 de diciembre", "el 18"
  const reMes = new RegExp(`\\b(?:el |para el |dia )?(\\d{1,2}) de (${MESES.join("|")})(?: de (\\d{4}))?\\b`);
  if ((m = t.match(reMes))) {
    let y = m[3] ? Number(m[3]) : Number(hoy.slice(0, 4));
    let f = `${y}-${pad(MESES.indexOf(m[2]) + 1)}-${pad(m[1])}`;
    if (!m[3] && f < hoy) f = `${y + 1}-${f.slice(5)}`;
    return { fecha: f, trozo: m[0] };
  }
  // "este viernes", "el proximo lunes", "el lunes que viene", "el martes"
  const reDia = new RegExp(`\\b(este |esta |el proximo |proximo |el |para el |de |el dia )?(${DIAS.join("|")})( que viene| de la semana que viene| siguiente)?\\b`);
  if ((m = t.match(reDia))) {
    const objetivo = DIAS.indexOf(m[2]);
    const w = aFecha(hoy).getDay();
    let n = (objetivo - w + 7) % 7;
    const siguiente = /proximo/.test(m[1] || "") || !!m[3];
    if (siguiente && n === 0) n = 7;
    if (/de la semana que viene/.test(m[3] || "")) n = n + (n <= ((8 - w) % 7 || 7) - 1 ? 7 : 0);
    return { fecha: sumar(hoy, n), trozo: m[0] };
  }
  if ((m = t.match(/\bel (\d{1,2})\b(?! de la)/))) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) {
      let [y, mes] = hoy.split("-").map(Number);
      let f = `${y}-${pad(mes)}-${pad(d)}`;
      if (f < hoy) { mes++; if (mes > 12) { mes = 1; y++; } f = `${y}-${pad(mes)}-${pad(d)}`; }
      return { fecha: f, trozo: m[0] };
    }
  }
  return null;
}

// ---------- Horas ----------
export function buscarHora(t) {
  let m;
  const re = /\b(?:a las |a la |sobre las |hacia las |las )(\d{1,2}|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)(?:[:.h](\d{2}))?(?: y (media|cuarto))?(?: menos cuarto)?(?:h\b| horas)?(?: (?:de la |por la )(manana|tarde|noche))?/;
  if ((m = t.match(re)) || (m = t.match(/\b(\d{1,2})[:.](\d{2})\b(?: (?:de la |por la )(manana|tarde|noche))?/))) {
    let h, min = 0, franja;
    if (m.length === 4) { h = Number(m[1]); min = Number(m[2]); franja = m[3]; }   // segundo patrón
    else {
      h = NUMEROS[m[1]] || Number(m[1]);
      min = m[2] ? Number(m[2]) : m[3] === "media" ? 30 : m[3] === "cuarto" ? 15 : 0;
      if (/menos cuarto/.test(m[0])) { h -= 1; min = 45; }
      franja = m[4];
    }
    if ((franja === "tarde" || franja === "noche") && h < 12) h += 12;
    if (h > 23 || min > 59) return null;
    return { hora: `${pad(h)}:${pad(min)}`, trozo: m[0] };
  }
  if ((m = t.match(/\b(?:a )?mediodia\b/))) return { hora: "12:00", trozo: m[0] };
  if ((m = t.match(/\bpor la manana\b|\ba primera hora\b/))) return { hora: "08:00", trozo: m[0] };
  if ((m = t.match(/\bpor la tarde\b/))) return { hora: "16:00", trozo: m[0] };
  return null;
}

// ---------- Personas, departamentos y obras ----------
const PALABRAS_VACIAS = new Set(["calle", "carrer", "camino", "cami", "avenida", "plaza", "obra", "reforma", "piso", "casa", "local", "palma", "de", "del", "la", "las", "los", "el", "en", "sta", "santa", "san", "con", "por"]);
const palabras = s => sinTildes(s).replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter(w => w.length >= 3 && !PALABRAS_VACIAS.has(w) && !/^\d+$/.test(w));

export function buscarObra(t, obras) {
  // 1) Frase tras "obra de/del/en": se compara con nombre y dirección
  const m = t.match(/\b(?:la obra|obra) (?:de |del |en |de la |de los )?([a-z0-9ñ' ]{3,40}?)(?=[,.;:]|$| y | para | antes | el | este | esta | desde | a las | avis| recuer| que )/);
  const candidatos = obras.map(o => {
    const nom = palabras(o.nombre), dir = palabras(o.direccion || "");
    let puntos = 0;
    // nombre completo dentro del texto
    if (sinTildes(o.nombre).length >= 4 && t.includes(sinTildes(o.nombre))) puntos += 10;
    const frase = m ? m[1] : "";
    const enFrase = frase ? palabras(frase) : [];
    nom.forEach(w => { if (new RegExp(`\\b${w}\\b`).test(t)) puntos += enFrase.includes(w) ? 4 : 2; });
    // dirección: la frase entera ("sa rapita") o sus palabras
    if (frase && sinTildes(o.direccion || "").includes(frase.trim()) && frase.trim().length >= 4) puntos += 6;
    dir.forEach(w => { if (enFrase.includes(w)) puntos += 2; });
    return { o, puntos };
  }).filter(c => c.puntos >= 2).sort((a, b) => b.puntos - a.puntos);
  if (!candidatos.length) return null;
  // Con poca coincidencia solo vale si es la única obra que encaja
  if (candidatos[0].puntos < 4 && candidatos.length > 1) return null;
  if (candidatos.length > 1 && candidatos[0].puntos === candidatos[1].puntos) return null;   // ambigua: que la elijan
  return { obra: candidatos[0].o, trozo: m ? m[0] : "" };
}

export function buscarResponsable(t, personas, departamentos) {
  const encontrados = [];
  departamentos.forEach(d => {
    const n = sinTildes(d.nombre);
    const re = new RegExp(`\\b(?:(?:desde |de |a |al |para |el |la |los )*(?:equipo |departamento |gente |chicos )?(?:de |del )?)?${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    const m = t.match(re);
    if (m) encontrados.push({ tipo: "departamento", id: d.id, nombre: d.nombre, pos: m.index, trozo: m[0] });
  });
  personas.forEach(p => {
    const nombres = [p.nombre, ...(p.alias || [])].filter(Boolean).map(sinTildes);
    for (const n of nombres) {
      const primero = n.split(/\s+/)[0];
      for (const c of [n, primero]) {
        if (c.length < 3) continue;
        const m = t.match(new RegExp(`\\b(?:a |para |que |avisa a |dile a )?${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
        if (m) { encontrados.push({ tipo: "persona", id: p.id, nombre: p.nombre, pos: m.index, trozo: m[0] }); return; }
      }
    }
  });
  if (!encontrados.length) return null;
  encontrados.sort((a, b) => a.pos - b.pos);
  return encontrados[0];
}

// ---------- Descripción breve ----------
// Subjuntivos frecuentes ("que se lleve") → infinitivo ("Llevar")
const IRREGULARES = { haga: "hacer", hagan: "hacer", ponga: "poner", traiga: "traer", recoja: "recoger", pida: "pedir", vaya: "ir", diga: "decir", vea: "ver", tenga: "tener", venga: "venir", salga: "salir", sepa: "saber", escoja: "escoger", elija: "elegir", reponga: "reponer", devuelva: "devolver", resuelva: "resolver", mueva: "mover", envie: "enviar", sustituya: "sustituir", construya: "construir", instale: "instalar", coja: "coger", abra: "abrir", escriba: "escribir", suba: "subir", reciba: "recibir", cubra: "cubrir" };
function aInfinitivo(v) {
  if (IRREGULARES[v]) return IRREGULARES[v];
  if (/(gue|que|ce)n?$/.test(v)) return v.replace(/guen?$/, "gar").replace(/quen?$/, "car").replace(/cen?$/, "zar");
  if (/en?$/.test(v) && v.length > 3) return v.replace(/en?$/, "ar");
  return v;
}

function limpiarTitulo(original, quitar) {
  let s = " " + original.replace(/\s+/g, " ").trim() + " ";
  const norm = () => sinTildes(s);
  // Quita los trozos ya interpretados (fecha, obra, responsable...) respetando tildes del original
  for (const q of quitar.filter(Boolean).sort((a, b) => b.length - a.length)) {
    const i = norm().indexOf(q);
    if (i >= 0) s = s.slice(0, i) + " " + s.slice(i + q.length);
  }
  // Fórmulas de cortesía y urgencia
  const formulas = [/\b(es |muy )?urgente( que)?\b/gi, /\burge( que)?\b/gi, /\bcuanto antes\b/gi, /\blo antes posible\b/gi, /\bpor favor\b/gi,
    /\b(hay que|habria que|habría que|tenemos que|tienes que|tiene que|necesito que|necesitamos que|quiero que|que alguien)\b/gi, /^\s*(que)\b/i];
  formulas.forEach(r => { s = s.replace(r, " "); });
  s = s.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[\s,.;:]+|[\s,.;:]+$/g, "").trim();
  // Palabras sueltas que quedan colgando al final ("... a", "... para", "antes del")
  let antes;
  do { antes = s; s = s.replace(/[\s,]+(a|al|a la|de|del|de la|en|en la|para|para la|por|antes de|antes del|hasta|hasta el|con|y|la|el|los|las)$/i, "").trim(); } while (s !== antes);
  // "se lleve un bote" → "llevar un bote"
  s = s.replace(/^(?:que )?se ([a-záéíóúñ]+)\b/i, (_, v) => aInfinitivo(sinTildes(v)));
  s = s.replace(/^(?:que )?([a-záéíóúñ]+)\b/i, (w, v) => {
    const sv = sinTildes(v);
    return /^(lleve|lleven|compre|compren|llame|llamen|mande|manden|prepare|preparen|revise|revisen|pase|pasen|cambie|cambien|limpie|limpien|monte|monten|desmonte|quite|quiten|repase|termine|terminen|acabe|acaben|entregue|entreguen|busque|busquen|recoja|recojan|traiga|traigan|haga|hagan|ponga|pongan|pida|pidan|envie|envien|instale|instalen|mueva|muevan|confirme|confirmen|avise|avisen|reserve|reserven|pague|paguen|cobre|cobren|lleve)$/.test(sv) ? aInfinitivo(sv) : w;
  });
  s = s.replace(/\s+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

// ---------- Todo junto ----------
export function interpretar(texto, { hoy, obras = [], personas = [], departamentos = [] } = {}) {
  const original = String(texto || "").trim();
  const t = sinTildes(original);
  const detectado = [];
  const res = { titulo: "", fechaLimite: "", obraId: "", responsable: null, prioridad: "normal", estado: "pendiente", recordatorios: [], detectado };

  if (/\b(urgente|urge|cuanto antes|lo antes posible|prioridad alta|prioritario)\b/.test(t)) { res.prioridad = "urgente"; detectado.push("prioridad"); }
  if (/\b(ya (lo )?estoy|en proceso|estamos con ello|en marcha)\b/.test(t)) res.estado = "en_curso";

  // Separa la parte del aviso: "Avisa al equipo de almacén el viernes a las 07:30"
  const reAviso = /(?:^|[.;,]\s*|\s+y\s+)((?:avisa|avisame|avisanos|avisadme|recuerdame|recuerdanos|recordad|recordar|recordatorio|pon(?:me)? un (?:aviso|recordatorio)|quiero (?:un aviso|que me avises)|que me avise|notifica)\b.*)$/;
  const mA = t.match(reAviso);
  const principal = mA ? t.slice(0, mA.index) : t;
  const aviso = mA ? mA[1] : "";

  const quitar = [];
  const fP = buscarFecha(principal, hoy);
  if (fP) { res.fechaLimite = fP.fecha; quitar.push(fP.trozo); detectado.push("fecha"); }

  const ob = buscarObra(t, obras);
  if (ob) { res.obraId = ob.obra.id; if (ob.trozo) quitar.push(ob.trozo); detectado.push("obra"); }

  // Responsable: primero el de la frase del aviso ("avisa al equipo de almacén"), si no, el de la instrucción
  const rA = aviso ? buscarResponsable(aviso, personas, departamentos) : null;
  const rP = buscarResponsable(principal, personas, departamentos);
  const r = rA || rP;
  if (r) { res.responsable = { tipo: r.tipo, id: r.id, nombre: r.nombre }; detectado.push("responsable"); }
  if (rP) quitar.push(rP.trozo);

  if (aviso) {
    const fA = buscarFecha(aviso, hoy);
    const hA = buscarHora(aviso);
    const dia = fA ? fA.fecha : (res.fechaLimite || hoy);
    if (hA || fA) {
      res.recordatorios.push({ cuando: `${dia}T${hA ? hA.hora : "08:00"}`, para: /\b(avisame|recuerdame|que me avise|me avises|ponme)\b/.test(aviso) ? "creador" : "responsable", origen: "auto" });
      detectado.push("recordatorio");
    }
    if (!res.fechaLimite && fA) res.fechaLimite = fA.fecha;
  }
  // Una hora en la instrucción principal sin frase de aviso no se pierde: va como recordatorio
  if (!aviso) {
    const hP = buscarHora(principal);
    if (hP && /\b(avis|recuer)/.test(t)) res.recordatorios.push({ cuando: `${res.fechaLimite || hoy}T${hP.hora}`, para: "responsable", origen: "auto" });
  }

  // Descripción breve: la instrucción principal sin lo ya interpretado
  const corteOriginal = mA ? original.slice(0, mA.index) : original;
  res.titulo = limpiarTitulo(corteOriginal, quitar).slice(0, 140);
  return res;
}
