// Fecha de pago de las ventas manuales. Siempre se interpreta y se muestra en
// hora de Argentina, aunque el servidor corra en UTC.
const TIME_ZONE = "America/Argentina/Buenos_Aires";

export function formatArDate(date: Date): string {
  return date.toLocaleDateString("es-AR", { timeZone: TIME_ZONE });
}

// "AAAA-MM-DD", el formato que usa <input type="date">.
export function toDateInput(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

// Una fecha elegida a mano se guarda al mediodía, para que no cambie de día
// por la diferencia horaria. Devuelve null si está vacía o no es válida.
export function parseDateInput(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00-03:00`);
  return Number.isNaN(date.getTime()) || toDateInput(date) !== value ? null : date;
}
