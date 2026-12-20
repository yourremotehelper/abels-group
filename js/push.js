// Avisos en el móvil con la app cerrada (Firebase Cloud Messaging).
// Guarda en "dispositivos" el código de este móvil u ordenador, para que el servidor de avisos sepa a quién mandarlos.
import { app, auth, db } from "./firebase-config.js";
// La librería de avisos se carga solo cuando hace falta: si falla (sin conexión...), el resto de la app sigue igual
const lib = () => import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js");
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Clave pública de Firebase (Configuración del proyecto > Cloud Messaging > Certificados de push web)
export const VAPID = "BApgapyGTp0nxMMs05E8pcsgaTJT4XDEQjSjLnNkwWM7MYqqaXlg1lpkXyGgYNaM8MUii7nbgNzPThdh80X0aac";

export async function avisosDisponibles() {
  try { return !!VAPID && "Notification" in window && "serviceWorker" in navigator && await (await lib()).isSupported(); } catch { return false; }
}

// Explica por qué no se pueden activar en este dispositivo (o "" si sí se puede)
export async function motivoSinAvisos() {
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  const instalada = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (!("Notification" in window) || !("serviceWorker" in navigator))
    return ios && !instalada ? "En iPhone hay que abrir la app desde su icono de la pantalla de inicio (no desde Safari)."
      : ios ? "Este iPhone necesita iOS 16.4 o más nuevo para recibir avisos. Actualízalo en Ajustes > General > Actualización de software."
      : "Este navegador no permite avisos. Prueba con Chrome.";
  try { if (!(await (await lib()).isSupported())) return "Este navegador no permite avisos. Prueba con Chrome (Android) o Safari con la app en la pantalla de inicio (iPhone)."; }
  catch { return "No se ha podido cargar el sistema de avisos. Comprueba la conexión a internet y vuelve a abrir la app."; }
  if (Notification.permission === "denied") return "Los avisos están bloqueados para esta app. Actívalos en los ajustes del móvil (Notificaciones) y vuelve a abrir la app.";
  return "";
}

// Registra este dispositivo. pedir = true muestra la pregunta de permiso (solo tras tocar un botón)
export async function activarAvisos(pedir = false) {
  if (!(await avisosDisponibles()) || !auth.currentUser) return "no-disponible";
  let permiso = Notification.permission;
  if (permiso === "default" && pedir) permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso;
  const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
  const { getMessaging, getToken, onMessage } = await lib();
  const messaging = getMessaging(app);
  const token = await getToken(messaging, { vapidKey: VAPID, serviceWorkerRegistration: reg });
  if (!token) return "sin-token";
  await setDoc(doc(db, "dispositivos", token), {
    uid: auth.currentUser.uid,
    plataforma: /iphone|ipad/i.test(navigator.userAgent) ? "iPhone" : /android/i.test(navigator.userAgent) ? "Android" : "Ordenador",
    actualizado: serverTimestamp()
  }, { merge: true });
  // Con la app abierta, los avisos ya salen dentro de la propia app (avisos.js): aquí no se repiten
  onMessage(messaging, () => {});
  return "ok";
}
