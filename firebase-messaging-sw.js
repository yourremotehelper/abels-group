// Service worker de avisos: recibe los avisos de tareas aunque la app esté cerrada
// (los envía el servidor de avisos de Cloudflare a través de Firebase Cloud Messaging).
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDzthbZfAc5P6UQPpqqoYjnq_HYN4Vqimw",
  authDomain: "abels-group.firebaseapp.com",
  projectId: "abels-group",
  storageBucket: "abels-group.firebasestorage.app",
  messagingSenderId: "385336229235",
  appId: "1:385336229235:web:8b8846de205630b5efd906"
});
const messaging = firebase.messaging();

// Los avisos llegan como "data": el service worker los muestra y, al tocarlos, abre la tarea
messaging.onBackgroundMessage(payload => {
  if (payload.notification) return;   // ya lo muestra Firebase por sí solo
  const d = payload.data || {};
  return self.registration.showNotification(d.titulo || "Abel's", {
    body: d.cuerpo || "",
    tag: d.tag || undefined,
    data: { url: d.url || "tareas.html" },
    requireInteraction: d.tipo === "recordatorio"
  });
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "tareas.html", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope) && "focus" in w) { w.navigate(url); return w.focus(); }
    return clients.openWindow(url);
  }));
});
