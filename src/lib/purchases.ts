// Mismo desglose de costos que trae la planilla del proveedor — se usa
// tanto en el cliente (vista previa mientras se completa el form) como en
// el server (cálculo definitivo, nunca se confía en lo que mande el
// navegador).
//
// Cotización, impuestos, costo por m³ e impuesto por pago con tarjeta se
// cargan una sola vez por compra (referencian a todo el lote, no a una
// línea puntual). Los impuestos se prorratean por `totalLotQuantity` (todo
// el lote) y el envío de la caja se prorratea por `quantity` (las unidades
// de esta línea nada más, porque la caja es de esta línea) — ambos pasan a
// formar parte del costo unitario de cada producto (`unitCostUsdFinal` /
// `unitCostPesos`, lo que termina siendo el costPrice del producto).
//
// El costo de envío de una línea es el volumen de UNA de sus cajas por el
// costo por m³ del lote, por la cantidad de cajas de esa línea (`boxCount`).
// Si la caja no viene completa (`boxCapacityUnits` = cuántas unidades entran
// llena, `quantity` = cuántas trae esta compra), el volumen de esa caja se
// prorratea por ese porcentaje: una caja para 100 unidades de la que solo
// llegan 60 ocupa el 60% del volumen declarado.
export function calcPurchaseCosts(input: {
  quantity: number;
  unitPriceUsd: number;
  exchangeRate: number;
  taxesPesos?: number;
  // Servicio anual del container (USD), del lote entero, y la fracción (0 a 1)
  // de la compra que representa esta línea: la línea se lleva ese porcentaje
  // del costo y lo reparte entre sus unidades.
  containerCostUsd?: number;
  containerShare?: number;
  // Envío al puerto (USD) del lote entero: se reparte igual que el container (la
  // línea se lleva el % de la compra que representa) y se suma al costo de sus unidades.
  portShippingUsd?: number;
  // Flete al depósito (pesos) del lote entero: se pasa a USD con la cotización, se reparte
  // igual que el container y se suma al costo de las unidades de la línea.
  depositFreightPesos?: number;
  // Costo neto e IVA por unidad (USD). Si la línea los trae, el costo unitario en pesos
  // se calcula con ellos: (costo neto con el recargo de tarjeta + IVA + container por unidad) × cotización.
  netPriceUsd?: number;
  vatUsd?: number;
  cardFeePercent?: number;
  totalLotQuantity?: number;
  boxWidthM?: number;
  boxLengthM?: number;
  boxHeightM?: number;
  boxCapacityUnits?: number;
  boxCount?: number;
  costPerCubicMeterUsd?: number;
}) {
  const {
    quantity,
    unitPriceUsd,
    exchangeRate,
    taxesPesos,
    containerCostUsd,
    containerShare,
    portShippingUsd,
    depositFreightPesos,
    netPriceUsd,
    vatUsd,
    cardFeePercent,
    totalLotQuantity,
    boxWidthM,
    boxLengthM,
    boxHeightM,
    boxCapacityUnits,
    boxCount,
    costPerCubicMeterUsd,
  } = input;
  // Si no se pasa la cantidad total del lote (ej. todavía no hay otras
  // líneas cargadas), se asume que esta línea es todo el lote.
  const lotQuantity = totalLotQuantity && totalLotQuantity > 0 ? totalLotQuantity : quantity;

  // El impuesto por pago con tarjeta encarece el dólar de lo que sale la
  // mercadería en sí (no el envío ni los impuestos locales, que no se
  // pagan con la tarjeta internacional) — ver `Total (cant. × precio
  // unitario)` en el resumen de la compra.
  const netUsdRaw = unitPriceUsd * quantity;
  const netUsd = netUsdRaw * (1 + (cardFeePercent ?? 0) / 100);

  const taxesUsd =
    taxesPesos !== undefined && exchangeRate > 0 ? taxesPesos / exchangeRate : undefined;
  const unitTaxesUsd = taxesUsd !== undefined && lotQuantity > 0 ? taxesUsd / lotQuantity : undefined;
  // Servicio del container: la línea se lleva el % de la compra que representa
  // (containerShare) del costo anual, y ese monto se reparte entre sus unidades.
  const containerLineUsd =
    containerCostUsd !== undefined && containerShare !== undefined
      ? containerCostUsd * containerShare
      : 0;
  const unitContainerUsd = quantity > 0 ? containerLineUsd / quantity : 0;
  const freightUsd = exchangeRate > 0 ? (depositFreightPesos ?? 0) / exchangeRate : 0;
  const portLineUsd = ((portShippingUsd ?? 0) + freightUsd) * (containerShare ?? 0);
  const unitPortUsd = quantity > 0 ? portLineUsd / quantity : 0;
  const totalUsd = netUsd + (unitTaxesUsd ?? 0) * quantity + containerLineUsd + portLineUsd;
  const unitCostUsd = quantity > 0 ? totalUsd / quantity : 0;

  const hasBoxDims = boxWidthM !== undefined && boxLengthM !== undefined && boxHeightM !== undefined;
  // Si la caja no viene completa, el volumen se prorratea por cuánto trae
  // esta compra respecto de lo que entra llena (tope en 100%: no se puede
  // ocupar más volumen que el de la caja entera).
  const boxFillRatio =
    boxCapacityUnits !== undefined && boxCapacityUnits > 0
      ? Math.min(quantity / boxCapacityUnits, 1)
      : 1;
  // Cantidad de cajas iguales que tiene esta línea — multiplica todo lo
  // anterior (volumen ya prorrateado por el llenado × costo por m³).
  const effectiveBoxCount = boxCount !== undefined && boxCount > 0 ? boxCount : 1;
  const boxVolumeM3 = hasBoxDims
    ? boxWidthM! * boxLengthM! * boxHeightM! * boxFillRatio * effectiveBoxCount
    : undefined;
  const boxShippingCostUsd =
    boxVolumeM3 !== undefined && costPerCubicMeterUsd !== undefined
      ? boxVolumeM3 * costPerCubicMeterUsd
      : undefined;

  // El envío de la caja se reparte entre las unidades de esta línea (no del
  // lote entero, la caja es de esta línea) y ahí sí pasa a integrar el
  // costo unitario del producto.
  const unitBoxShippingCostUsd =
    boxShippingCostUsd !== undefined && quantity > 0 ? boxShippingCostUsd / quantity : 0;
  // Método nuevo: si la línea tiene costo neto o IVA, el costo en pesos es
  // (costo neto con el recargo por pago con tarjeta + IVA) × cotización del dólar
  // (sin impuestos del lote ni envío de caja, que eran del método anterior), más lo
  // que le toca del servicio anual del container por unidad: si cambia el servicio,
  // cambian el costo en dólares y el costo unitario en pesos.
  if (netPriceUsd !== undefined || vatUsd !== undefined) {
    const unitGoodsUsd = (netPriceUsd ?? 0) * (1 + (cardFeePercent ?? 0) / 100) + (vatUsd ?? 0);
    const goodsUsd = unitGoodsUsd * quantity;
    return {
      taxesUsd,
      containerLineUsd,
      unitContainerUsd,
      portLineUsd,
      netUsd: goodsUsd,
      totalUsd: goodsUsd + containerLineUsd + portLineUsd,
      unitCostUsd: unitGoodsUsd + unitContainerUsd + unitPortUsd,
      unitCostUsdFinal: unitGoodsUsd + unitContainerUsd + unitPortUsd,
      unitCostPesos: Math.round((unitGoodsUsd + unitContainerUsd + unitPortUsd) * exchangeRate),
      boxVolumeM3,
      boxFillRatio,
      boxShippingCostUsd,
    };
  }

  const unitCostUsdFinal = unitCostUsd + unitBoxShippingCostUsd;
  const unitCostPesos = Math.round(unitCostUsdFinal * exchangeRate);

  return {
    taxesUsd,
    containerLineUsd,
    unitContainerUsd,
    portLineUsd,
    netUsd,
    totalUsd,
    unitCostUsd,
    unitCostUsdFinal,
    unitCostPesos,
    boxVolumeM3,
    boxFillRatio,
    boxShippingCostUsd,
  };
}

// Peso de una línea dentro de la compra, para repartir costos del lote (como el
// servicio del container) en proporción: su costo total operación (cantidad ×
// (costo neto + IVA)) y, si todavía no tiene costo neto ni IVA cargados, lo que
// cuesta según su precio unitario.
export function purchaseLineBase(line: {
  quantity: number;
  unitPriceUsd: number;
  netPriceUsd?: number;
  vatUsd?: number;
}): number {
  if (line.netPriceUsd !== undefined || line.vatUsd !== undefined) {
    return line.quantity * ((line.netPriceUsd ?? 0) + (line.vatUsd ?? 0));
  }
  return line.quantity * line.unitPriceUsd;
}

// Compra por avión: el envío (USD) y los impuestos nacionales (pesos) son de la compra
// entera y se suman al costo de los productos, repartidos entre las líneas en proporción
// a lo que vale cada una (cantidad × precio unitario).
export function airLineBase(line: { quantity: number; unitPriceUsd: number }): number {
  return line.quantity * line.unitPriceUsd;
}

export function calcAirLineCosts(input: {
  quantity: number;
  unitPriceUsd: number;
  exchangeRate: number;
  shippingCostUsd?: number;
  nationalTaxesPesos?: number;
  // Recargo por pago con tarjeta (%): se aplica a mercadería + envío, no a los impuestos nacionales.
  cardFeePercent?: number;
  // Fracción (0 a 1) de la compra que representa esta línea.
  lineShare: number;
}) {
  const { quantity, unitPriceUsd, exchangeRate, shippingCostUsd, nationalTaxesPesos, cardFeePercent, lineShare } = input;
  const goodsUsd = quantity * unitPriceUsd;
  const shippingLineUsd = (shippingCostUsd ?? 0) * lineShare;
  const taxesLineUsd = exchangeRate > 0 ? ((nationalTaxesPesos ?? 0) / exchangeRate) * lineShare : 0;
  const cardFeeUsd = (goodsUsd + shippingLineUsd) * ((cardFeePercent ?? 0) / 100);
  const totalUsd = goodsUsd + shippingLineUsd + cardFeeUsd + taxesLineUsd;
  const unitCostUsd = quantity > 0 ? totalUsd / quantity : 0;
  return {
    goodsUsd,
    shippingLineUsd,
    taxesLineUsd,
    cardFeeUsd,
    totalUsd,
    unitCostUsd,
    unitCostPesos: Math.round(unitCostUsd * exchangeRate),
  };
}
