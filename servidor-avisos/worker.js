// Servidor de avisos de Abel's (Cloudflare Worker, plan gratuito).
// Cada minuto revisa las tareas en Firebase y manda al móvil:
//   · "Nueva tarea" a su responsable (o a todo su departamento)
//   · los recordatorios que hayan llegado a su hora
// Necesita un secreto llamado SERVICE_ACCOUNT con el JSON de la clave privada de Firebase
// (Configuración del proyecto > Cuentas de servicio > Generar nueva clave privada).

const PROYECTO = "abels-group";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/(default)/documents`;
const APP = "https://yourremotehelper.github.io/abels-group/";
const MAX_ENVIOS = 30;   // el plan gratuito permite 50 peticiones por ejecución

export default {
  async scheduled(evento, env, ctx) { ctx.waitUntil(revisar(env)); },
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/probar") {
      try { return Response.json(await revisar(env)); }
      catch (e) { return Response.json({ error: String(e && e.message || e) }, { status: 500 }); }
    }
    return new Response("Servidor de avisos de Abel's: funcionando.");
  }
};

// ---------- Lógica (sin red: se puede probar aparte) ----------
export function ahoraMadrid(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const restar = (cuando, horas) => { const d = new Date(cuando + ":00Z"); d.setUTCHours(d.getUTCHours() - horas); return d.toISOString().slice(0, 16); };

function responsableDe(t) {
  if (t.responsableTipo) return { tipo: t.responsableTipo, id: t.responsableId || "" };
  return t.asignadoA ? { tipo: "persona", id: t.asignadoA } : null;
}
export function destinatarios(t, para, departamentos) {
  if (para === "creador") return t.creadoPor ? [t.creadoPor] : [];
  const r = responsableDe(t);
  if (!r) return t.creadoPor ? [t.creadoPor] : [];
  if (r.tipo === "persona") return [r.id];
  const d = departamentos.find(x => x.id === r.id);
  const m = (d && d.miembros) || [];
  return m.length ? m : (t.creadoPor ? [t.creadoPor] : []);
}
const textoCuando = c => { const [f, h] = c.split("T"); const [, m, d] = f.split("-"); return `${d}/${m} a las ${h}`; };

// Devuelve los avisos a mandar y los cambios a guardar en cada tarea
export function calcularEnvios(tareas, departamentos, ahora) {
  const envios = [], cambios = [];
  const hace2dias = restar(ahora, 48), hace1dia = restar(ahora, 24);
  for (const t of tareas) {
    if (t.estado === "hecho") continue;
    const url = APP + "tareas.html?t=" + encodeURIComponent(t.id);
    // Tarea nueva (solo las creadas con la gestión de tareas nueva y de los dos últimos días)
    if (Array.isArray(t.vistaPor) && !t.pushNueva && (t.fechaCreacion || "") >= hace2dias.slice(0, 10)) {
      const para = destinatarios(t, "responsable", departamentos).filter(u => u !== t.creadoPor && !t.vistaPor.includes(u));
      if (para.length) envios.push({ uids: para, titulo: `📌 Nueva tarea${t.prioridad === "urgente" ? " · urgente" : ""}`, cuerpo: `${t.titulo}${t.creadoPorNombre ? " (de " + t.creadoPorNombre + ")" : ""}`, url, tag: "n-" + t.id, tipo: "nueva" });
      cambios.push({ id: t.id, campo: "pushNueva", valor: true });
    }
    // Recordatorios que ya han llegado a su hora (y no son de hace más de un día)
    const recs = t.recordatorios || [];
    let tocado = false;
    const nuevos = recs.map(r => {
      if (!r || r.pushEnviado || !r.cuando || r.cuando > ahora) return r;
      tocado = true;
      if (r.cuando >= hace1dia) {
        const para = destinatarios(t, r.para, departamentos).filter(u => !(r.vistoPor || []).includes(u));
        if (para.length) envios.push({ uids: para, titulo: "⏰ " + t.titulo, cuerpo: `Recordatorio: ${textoCuando(r.cuando)}${t.prioridad === "urgente" ? " · urgente" : ""}`, url, tag: "r-" + t.id + "-" + r.id, tipo: "recordatorio" });
      }
      return { ...r, pushEnviado: true };
    });
    if (tocado) cambios.push({ id: t.id, campo: "recordatorios", valor: nuevos });
  }
  return { envios, cambios };
}

// ---------- Firestore (formato REST) ----------
export function deValor(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(deValor);
  if ("mapValue" in v) return deCampos(v.mapValue.fields || {});
  return null;
}
export const deCampos = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, deValor(v)]));
export function aValor(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === "string") return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(aValor) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, aValor(v)])) } };
}

async function listar(coleccion, token) {
  const out = [];
  let pagina = "";
  do {
    const r = await fetch(`${BASE}/${coleccion}?pageSize=300${pagina ? "&pageToken=" + pagina : ""}`, { headers: { Authorization: "Bearer " + token } });
    if (!r.ok) throw new Error(`Leer ${coleccion}: ${r.status} ${await r.text()}`);
    const j = await r.json();
    (j.documents || []).forEach(d => out.push({ id: d.name.split("/").pop(), ...deCampos(d.fields || {}) }));
    pagina = j.nextPageToken || "";
  } while (pagina);
  return out;
}

// ---------- Acceso a Google con la cuenta de servicio ----------
let cache = { token: "", caduca: 0 };
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlTxt = s => b64url(new TextEncoder().encode(s));
async function tokenGoogle(env) {
  if (cache.token && Date.now() < cache.caduca) return cache.token;
  const sa = JSON.parse(env.SERVICE_ACCOUNT);
  const ahora = Math.floor(Date.now() / 1000);
  const cab = b64urlTxt(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const cuerpo = b64urlTxt(JSON.stringify({
    iss: sa.client_email, aud: sa.token_uri || "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging"
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const clave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", clave, new TextEncoder().encode(cab + "." + cuerpo));
  const jwt = cab + "." + cuerpo + "." + b64url(firma);
  const r = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + jwt
  });
  if (!r.ok) throw new Error("Acceso a Google: " + r.status + " " + await r.text());
  const j = await r.json();
  cache = { token: j.access_token, caduca: Date.now() + (j.expires_in - 120) * 1000 };
  return cache.token;
}

// ---------- Ejecución ----------
async function revisar(env) {
  const token = await tokenGoogle(env);
  const [tareas, dispositivos, cfg] = await Promise.all([
    listar("tareas", token), listar("dispositivos", token),
    fetch(`${BASE}/config/tareas`, { headers: { Authorization: "Bearer " + token } }).then(r => r.ok ? r.json() : null)
  ]);
  const departamentos = cfg && cfg.fields ? (deCampos(cfg.fields).departamentos || []) : [];
  const ahora = ahoraMadrid();
  const { envios, cambios } = calcularEnvios(tareas, departamentos, ahora);
  const tokensDe = uid => dispositivos.filter(d => d.uid === uid).map(d => d.id);
  let enviados = 0, fallidos = 0, peticiones = 4;
  // Primero se marca como avisado (así nunca se repite un aviso aunque algo falle después)
  for (const c of cambios) {
    if (peticiones >= 48) break;
    peticiones++;
    await fetch(`${BASE}/tareas/${c.id}?updateMask.fieldPaths=${c.campo}`, {
      method: "PATCH", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { [c.campo]: aValor(c.valor) } })
    });
  }
  for (const e of envios) {
    for (const uid of e.uids) for (const tk of tokensDe(uid)) {
      if (enviados + fallidos >= MAX_ENVIOS || peticiones >= 49) break;
      peticiones++;
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${PROYECTO}/messages:send`, {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ message: {
          token: tk,
          data: { titulo: e.titulo, cuerpo: e.cuerpo, url: e.url, tag: e.tag, tipo: e.tipo },
          webpush: { headers: { Urgency: "high", TTL: "86400" }, notification: { title: e.titulo, body: e.cuerpo, tag: e.tag }, fcm_options: { link: e.url } }
        } })
      });
      if (r.ok) enviados++;
      else {
        fallidos++;
        // Móvil que ya no existe o quitó el permiso: se borra para no volver a intentarlo
        if ((r.status === 404 || r.status === 400) && peticiones < 50) { peticiones++; await fetch(`${BASE}/dispositivos/${encodeURIComponent(tk)}`, { method: "DELETE", headers: { Authorization: "Bearer " + token } }); }
      }
    }
  }
  return { ahora, tareas: tareas.length, dispositivos: dispositivos.length, avisos: envios.length, enviados, fallidos };
}
