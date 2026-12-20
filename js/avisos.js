// Avisos de tareas en todas las pantallas de la app:
//  · Tarea nueva: aviso inmediato a la persona responsable (o a todo su departamento).
//  · Recordatorios: ventana emergente a la fecha y hora programadas.
// Funcionan con la app abierta (en primer o segundo plano). Si estaba cerrada, salen al abrirla.
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, onSnapshot, updateDoc, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { activarAvisos, avisosDisponibles } from "./push.js";
import {
  recordatoriosPendientes, tareasNuevasPara, nombrePrioridad, textoRecordatorio, fechaBonita, DEPARTAMENTOS_INICIALES
} from "./tareas.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ahoraTxt = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

let uid = null, tareas = [], departamentos = DEPARTAMENTOS_INICIALES, listo = false;
const mostradas = new Set();      // avisos ya en pantalla en esta visita
const notificadas = new Set();    // avisos ya enviados al sistema (móvil/ordenador)

function estilos() {
  if (document.getElementById("avisos-estilos")) return;
  const s = document.createElement("style");
  s.id = "avisos-estilos";
  s.textContent = `
    .av-pila { position: fixed; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); z-index: 2100; display: flex; flex-direction: column; gap: 8px; width: min(380px, calc(100% - 24px)); }
    .av-toast { background: #fff; border: 1px solid #E5E1D8; border-left: 5px solid #D95B30; border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.18); padding: 12px 14px; font: 14px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #1F1F1F; }
    .av-toast.urg { border-left-color: #C62828; }
    .av-toast .av-tit { font-weight: 700; margin-bottom: 2px; }
    .av-toast .av-sub { font-size: 12px; color: #6B6B6B; }
    .av-toast .av-acc { display: flex; gap: 8px; margin-top: 8px; }
    .av-toast button { height: 34px; padding: 0 12px; border-radius: 8px; border: 1px solid #E5E1D8; background: #F7F5F0; font: 600 13px inherit; font-family: inherit; cursor: pointer; color: #1F1F1F; }
    .av-toast button.prim { background: #D95B30; border-color: #D95B30; color: #fff; }
    .av-fondo { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 2200; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .av-modal { background: #fff; border-radius: 16px; padding: 20px; width: min(440px, 100%); box-shadow: 0 12px 40px rgba(0,0,0,.3); font: 15px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #1F1F1F; }
    .av-modal .av-icono { font-size: 34px; }
    .av-modal h2 { font-size: 18px; margin: 6px 0 4px; }
    .av-modal p { margin: 4px 0; color: #4A4A4A; font-size: 14px; }
    .av-modal .av-acc { display: flex; gap: 8px; margin-top: 16px; }
    .av-modal button { flex: 1; height: 44px; border-radius: 10px; border: 1px solid #E5E1D8; background: #F7F5F0; font: 600 15px inherit; font-family: inherit; cursor: pointer; color: #1F1F1F; }
    .av-modal button.prim { background: #D95B30; border-color: #D95B30; color: #fff; }
  `;
  document.head.appendChild(s);
}

function pila() {
  let p = document.getElementById("avPila");
  if (!p) { p = document.createElement("div"); p.id = "avPila"; p.className = "av-pila"; p.setAttribute("aria-live", "polite"); document.body.appendChild(p); }
  return p;
}

const irATarea = id => { window.location.href = "tareas.html?t=" + encodeURIComponent(id); };

function notificarSistema(clave, titulo, cuerpo, id) {
  if (notificadas.has(clave)) return;
  notificadas.add(clave);
  try {
    if (!("Notification" in window) || Notification.permission !== "granted" || !document.hidden) return;
    const n = new Notification(titulo, { body: cuerpo, tag: clave });
    n.onclick = () => { window.focus(); irATarea(id); };
  } catch {}
}

// ---------- Tarea nueva ----------
function avisoNueva(t) {
  const clave = "n-" + t.id;   // mismo nombre que el aviso del móvil: si llegan los dos, se ve uno
  if (mostradas.has(clave)) return;
  mostradas.add(clave);
  estilos();
  const el = document.createElement("div");
  el.className = "av-toast" + (t.prioridad === "urgente" ? " urg" : "");
  el.innerHTML = `<div class="av-tit">📌 Nueva tarea${t.prioridad === "urgente" ? " · 🔴 Urgente" : ""}</div>
    <div>${esc(t.titulo)}</div>
    <div class="av-sub">De ${esc(t.creadoPorNombre || "—")}${t.fechaLimite ? " · para el " + esc(fechaBonita(t.fechaLimite)) : ""}${t.obraNombre ? " · " + esc(t.obraNombre) : ""}</div>
    <div class="av-acc"><button class="prim">Ver tarea</button><button>Entendido</button></div>`;
  const visto = async () => { el.remove(); try { await updateDoc(doc(db, "tareas", t.id), { vistaPor: arrayUnion(uid) }); } catch (e) { console.error(e); } };
  el.querySelector(".prim").addEventListener("click", async () => { await visto(); irATarea(t.id); });
  el.querySelectorAll("button")[1].addEventListener("click", visto);
  pila().appendChild(el);
  notificarSistema(clave, "Nueva tarea" + (t.prioridad === "urgente" ? " (urgente)" : ""), t.titulo, t.id);
}

// ---------- Recordatorio emergente (de uno en uno) ----------
let modalAbierto = false;
function avisoRecordatorio({ t, r }) {
  const clave = "r-" + t.id + "-" + r.id;
  notificarSistema(clave, "⏰ Recordatorio", t.titulo, t.id);
  if (modalAbierto || mostradas.has(clave)) return;
  mostradas.add(clave);
  modalAbierto = true;
  estilos();
  const fondo = document.createElement("div");
  fondo.className = "av-fondo";
  fondo.innerHTML = `<div class="av-modal" role="alertdialog" aria-labelledby="avTit">
    <div class="av-icono">⏰</div>
    <h2 id="avTit">${esc(t.titulo)}</h2>
    <p>Recordatorio: ${esc(textoRecordatorio(r.cuando))}</p>
    <p>${esc(nombrePrioridad(t.prioridad))}${t.obraNombre ? " · 🏗️ " + esc(t.obraNombre) : ""}${t.fechaLimite ? " · 📅 " + esc(fechaBonita(t.fechaLimite)) : ""}</p>
    ${r.nota ? `<p>${esc(r.nota)}</p>` : ""}
    <div class="av-acc"><button>Entendido</button><button class="prim">Ver tarea</button></div>
  </div>`;
  const cerrar = async () => {
    fondo.remove(); modalAbierto = false;
    try {
      const ref = doc(db, "tareas", t.id);
      const s = await getDoc(ref);
      if (s.exists()) {
        const lista = (s.data().recordatorios || []).map(x => x.id === r.id ? { ...x, vistoPor: [...new Set([...(x.vistoPor || []), uid])] } : x);
        await updateDoc(ref, { recordatorios: lista });
      }
    } catch (e) { console.error(e); }
    revisar();
  };
  fondo.querySelectorAll("button")[0].addEventListener("click", cerrar);
  fondo.querySelector(".prim").addEventListener("click", async () => { await cerrar(); irATarea(t.id); });
  document.body.appendChild(fondo);
}

function ofrecerAvisos() {
  try { if (localStorage.getItem("avisos.ofrecido") === new Date().toDateString()) return; } catch {}
  estilos();
  const el = document.createElement("div");
  el.className = "av-toast";
  el.innerHTML = `<div class="av-tit">🔔 Avisos de tareas</div>
    <div>Activa los avisos para enterarte de las tareas nuevas y los recordatorios aunque la app esté cerrada.</div>
    <div class="av-acc"><button class="prim">Activar</button><button>Ahora no</button></div>`;
  el.querySelector(".prim").addEventListener("click", async () => {
    el.remove();
    try { const r = await activarAvisos(true); if (r === "denied") alert("Has bloqueado los avisos. Se pueden activar desde los ajustes del móvil, en las notificaciones de la app."); }
    catch (e) { console.error(e); alert("No se han podido activar los avisos en este dispositivo."); }
  });
  el.querySelectorAll("button")[1].addEventListener("click", () => { el.remove(); try { localStorage.setItem("avisos.ofrecido", new Date().toDateString()); } catch {} });
  pila().appendChild(el);
}

function revisar() {
  if (!uid || !listo) return;
  tareasNuevasPara(tareas, uid, departamentos).forEach(avisoNueva);
  const pend = recordatoriosPendientes(tareas, uid, departamentos, ahoraTxt());
  if (pend.length) avisoRecordatorio(pend[0]);
}

onAuthStateChanged(auth, user => {
  if (!user) return;
  uid = user.uid;
  onSnapshot(doc(db, "config", "tareas"), s => {
    const d = s.exists() ? s.data().departamentos : null;
    departamentos = Array.isArray(d) && d.length ? d : DEPARTAMENTOS_INICIALES;
    revisar();
  }, () => {});
  onSnapshot(collection(db, "tareas"), snap => {
    tareas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    listo = true;
    revisar();
  }, err => console.warn("Avisos de tareas sin acceso:", err.message || err));
  setInterval(revisar, 30 * 1000);
  // Avisos con la app cerrada: si ya dio permiso, se renueva el registro de este móvil;
  // si aún no, en el inicio se le ofrece activarlos (iPhone exige que sea al tocar un botón)
  avisosDisponibles().then(ok => {
    if (!ok) return;
    if (Notification.permission === "granted") activarAvisos(false).catch(e => console.warn("Avisos:", e));
    else if (Notification.permission === "default" && /dashboard\.html$|\/$/.test(location.pathname)) ofrecerAvisos();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisar(); });
});
