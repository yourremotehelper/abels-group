// Coste de personal por obra: horas normales y extra de cada trabajador, cada una a su precio.
// Sin dependencias de Firebase para poder probarlo aparte.
import { nombreDocumento } from "./registro.js";

const r2 = n => Math.round(n * 100) / 100;

/**
 * obras: [{ id, nombre }]
 * empleados: [{ id, nombre, ... }]
 * fichajesPorObra: { obraId: [{ empleadoId, empleadoNombre, horaEntrada, horaSalida, horasExtra, presenciaConfirmada }] }
 * horasTrabajadas(entrada, salida) → horas (ya sin el descanso)
 * precioNormal(empId), precioExtra(empId) → €/h
 */
export function calcularCostePersonal({ obras, empleados, fichajesPorObra, horasTrabajadas, precioNormal, precioExtra }) {
  const sinPrecioNormal = new Set(), sinPrecioExtra = new Set();
  const personas = new Set();
  let sinHoras = 0;
  const lista = [];

  for (const o of obras) {
    const fichajes = (fichajesPorObra[o.id] || []).filter(f => f.presenciaConfirmada !== false);
    if (!fichajes.length) continue;
    const porEmp = {};
    for (const f of fichajes) {
      const id = f.empleadoId || f.empleadoNombre || "?";
      const emp = empleados.find(e => e.id === f.empleadoId) || { id, nombre: f.empleadoNombre || "Sin nombre" };
      const t = porEmp[id] ||= { id, nombre: emp.nombre || f.empleadoNombre || "Sin nombre", nombreDoc: nombreDocumento(emp) || emp.nombre || "", dias: 0, horas: 0, horasExtra: 0 };
      const extra = Math.max(0, Number(f.horasExtra) || 0);
      let total = 0;
      if (f.horaEntrada && f.horaSalida) total = Math.max(0, Number(horasTrabajadas(f.horaEntrada, f.horaSalida)) || 0);
      else sinHoras++;
      // Si la extra apuntada supera lo fichado (o no hay horas de entrada/salida), las horas normales quedan en 0
      t.horas += Math.max(total, extra);
      t.horasExtra += extra;
      t.dias++;
    }
    const trabajadores = Object.values(porEmp).map(t => {
      t.horasNormales = r2(Math.max(0, t.horas - t.horasExtra));
      t.horasExtra = r2(t.horasExtra);
      t.precioNormal = Number(precioNormal(t.id)) || 0;
      t.precioExtra = Number(precioExtra(t.id)) || 0;
      if (t.horasNormales > 0 && !t.precioNormal) sinPrecioNormal.add(t.nombre);
      if (t.horasExtra > 0 && !t.precioExtra) sinPrecioExtra.add(t.nombre);
      t.costeNormales = r2(t.horasNormales * t.precioNormal);
      t.costeExtra = r2(t.horasExtra * t.precioExtra);
      t.total = r2(t.costeNormales + t.costeExtra);
      personas.add(t.id);
      return t;
    }).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
    const suma = k => r2(trabajadores.reduce((s, t) => s + t[k], 0));
    lista.push({
      id: o.id, nombre: o.nombre || "Sin nombre", trabajadores,
      horasNormales: suma("horasNormales"), costeNormales: suma("costeNormales"),
      horasExtra: suma("horasExtra"), costeExtra: suma("costeExtra"), total: suma("total")
    });
  }
  lista.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const suma = k => r2(lista.reduce((s, o) => s + o[k], 0));
  return {
    obras: lista,
    totales: { trabajadores: personas.size, horasNormales: suma("horasNormales"), costeNormales: suma("costeNormales"), horasExtra: suma("horasExtra"), costeExtra: suma("costeExtra"), total: suma("total") },
    sinPrecioNormal: [...sinPrecioNormal], sinPrecioExtra: [...sinPrecioExtra], sinHoras
  };
}
