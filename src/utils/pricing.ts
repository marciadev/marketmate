export function formatMoney(value: number): string {
  return `$${Number(value).toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRelativeDate(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diffDays = Math.floor((now - then) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return 'hoy';
  if (diffDays === 1) return 'hace 1 día';
  return `hace ${diffDays} días`;
}

/**
 * Normaliza el precio a $/kg, $/L o $/u según unit_quantity y base_unit.
 * Ej: $2.700 por 900 ml -> "$3.000 / L"
 */
export function formatNormalizedPrice(
  price: number,
  unitQuantity: number,
  baseUnit: string
): string | null {
  if (!unitQuantity || unitQuantity <= 0 || price <= 0) return null;

  const unit = baseUnit.toLowerCase();

  if (unit === 'g') {
    const perKg = (price / unitQuantity) * 1000;
    return `${formatMoney(perKg)} / kg`;
  }
  if (unit === 'kg') {
    return `${formatMoney(price / unitQuantity)} / kg`;
  }
  if (unit === 'ml') {
    const perL = (price / unitQuantity) * 1000;
    return `${formatMoney(perL)} / L`;
  }
  if (unit === 'l') {
    return `${formatMoney(price / unitQuantity)} / L`;
  }
  if (unit === 'u' && unitQuantity > 1) {
    return `${formatMoney(price / unitQuantity)} / u`;
  }

  return null;
}