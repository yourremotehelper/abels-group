// PDF del calendario de obra para el cliente: tabla de fases y diagrama de barras (sin importes).
import { cabeceraPDF } from "./documentos.js";
import { esLaborable, sumarDias, fechaCorta } from "./calendario.js";

const aFecha = s => new Date(s + "T12:00:00");
const bonita = s => s ? s.split("-").reverse().join("/") : "";
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export function pdfCalendario(obra, cal, op = {}) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = 297, H = 210, M = 14;
  const festivos = op.festivos || {};
  cabeceraPDF(pdf, "CALENDARIO DE OBRA", W, M);
  const g = obra.gestion || {};
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(12);
  pdf.text(obra.nombre || "Obra", M, 42);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
  pdf.text([g.cliente ? "Cliente: " + g.cliente : "", obra.direccion || ""].filter(Boolean).join("   ·   "), M, 47.5);
  pdf.text(`Inicio: ${bonita(cal.inicio)}   ·   Fin previsto: ${bonita(cal.fin)}   ·   Fecha del calendario: ${bonita(op.hoy)}`, M, 53);

  const fases = cal.fases.filter(f => !f.sinDias);
  // Diagrama
  let desde = cal.inicio, hasta = cal.fin;
  if (op.hoy && op.hoy > desde && op.hoy < hasta) { /* dentro */ }
  while (aFecha(desde).getDay() !== 1) desde = sumarDias(desde, -1);
  hasta = sumarDias(hasta, 2);
  const nDias = Math.round((aFecha(hasta) - aFecha(desde)) / 86400000) + 1;
  const xEt = M, anchoEt = 62, x0 = M + anchoEt, anchoG = W - M - x0;
  const kd = anchoG / nDias;
  const X = s => x0 + Math.round((aFecha(s) - aFecha(desde)) / 86400000) * kd;
  let y = 60;
  const altoFila = Math.min(13, Math.max(6, (H - 20 - y - 12) / Math.max(1, fases.length)));

  // Cabecera de meses y semanas
  pdf.setFillColor(251, 250, 248); pdf.rect(xEt, y, W - 2 * M, 10, "F");
  pdf.setFontSize(7.5); pdf.setTextColor(90);
  for (let i = 0; i < nDias; i++) {
    const s = sumarDias(desde, i), d = aFecha(s), x = x0 + i * kd;
    if (d.getDate() === 1 || i === 0) { pdf.setFont("helvetica", "bold"); pdf.text(`${MESES[d.getMonth()]} ${d.getFullYear()}`, x + 1, y + 4); pdf.setFont("helvetica", "normal"); }
    if (d.getDay() === 1) pdf.text(String(d.getDate()), x + 0.6, y + 8.5);
  }
  y += 10;
  const yIni = y, yFin = y + altoFila * fases.length;
  // Días no laborables sombreados y líneas de semana
  for (let i = 0; i < nDias; i++) {
    const s = sumarDias(desde, i), x = x0 + i * kd;
    if (!esLaborable(s, festivos)) { pdf.setFillColor(242, 240, 236); pdf.rect(x, yIni, kd, yFin - yIni, "F"); }
    if (aFecha(s).getDay() === 1) { pdf.setDrawColor(225, 221, 214); pdf.setLineWidth(0.15); pdf.line(x, yIni - 10, x, yFin); }
  }
  pdf.setTextColor(0);
  fases.forEach((f, k) => {
    const yy = yIni + k * altoFila;
    pdf.setDrawColor(235, 232, 226); pdf.setLineWidth(0.15); pdf.line(xEt, yy + altoFila, W - M, yy + altoFila);
    pdf.setFontSize(8.5); pdf.setFont("helvetica", "bold");
    pdf.text(pdf.splitTextToSize(`${k + 1}. ${f.nombre || "Fase"}`, anchoEt - 3)[0], xEt + 1, yy + altoFila / 2 - 0.3);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(110);
    pdf.text(`${fechaCorta(f.inicio)} – ${fechaCorta(f.fin)} · ${f.dias} días`, xEt + 1, yy + altoFila / 2 + 3);
    pdf.setTextColor(0);
    const x1 = X(f.inicio), x2 = X(f.fin) + kd, bh = Math.min(7, altoFila - 3), by = yy + (altoFila - bh) / 2;
    const color = f.estado === "hecha" ? [99, 153, 34] : f.estado === "retrasada" ? [163, 45, 45] : f.estado === "enCurso" ? [217, 138, 16] : [74, 124, 194];
    const claro = color.map(c => Math.round(c + (255 - c) * 0.72));
    pdf.setFillColor(...claro); pdf.roundedRect(x1, by, Math.max(kd, x2 - x1), bh, 1, 1, "F");
    if (f.avance > 0) { pdf.setFillColor(...color); pdf.roundedRect(x1, by, Math.max(0.8, (x2 - x1) * f.avance / 100), bh, 1, 1, "F"); }
    if (bh >= 4) { pdf.setFontSize(6.5); pdf.setTextColor(20); pdf.text(`${Math.round(f.avance)} %`, x1 + 1.2, by + bh / 2 + 1.1); pdf.setTextColor(0); }
  });
  pdf.setDrawColor(200); pdf.setLineWidth(0.2); pdf.line(x0, yIni - 10, x0, yFin);
  // Línea de hoy
  if (op.hoy && op.hoy >= desde && op.hoy <= hasta) {
    const xh = X(op.hoy) + kd / 2;
    pdf.setDrawColor(216, 90, 48); pdf.setLineWidth(0.5); pdf.line(xh, yIni - 2, xh, yFin);
    pdf.setFontSize(7); pdf.setTextColor(216, 90, 48); pdf.text("hoy", xh + 0.8, yIni - 0.6); pdf.setTextColor(0);
  }
  y = yFin + 6;
  pdf.setFontSize(8); pdf.setTextColor(110);
  pdf.text("Fechas estimadas en días laborables (sin fines de semana ni festivos). Pueden variar por causas ajenas a la obra, cambios solicitados o suministro de materiales.", M, Math.min(y, H - 14));
  pdf.setTextColor(0);
  return pdf;
}
