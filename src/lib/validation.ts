import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto").max(120),
  email: z.string().trim().email("El email no es válido"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  message: z.string().trim().min(5, "Contanos un poco más").max(2000),
  // Campo señuelo: invisible para personas, si viene lleno es un bot.
  website: z.string().max(0).optional().or(z.literal("")),
});

export const reviewSchema = z.object({
  productId: z.string().min(1),
  author: z.string().trim().min(2, "Ingresá tu nombre").max(80),
  rating: z.coerce
    .number({ message: "Elegí una calificación" })
    .int()
    .min(1, "Elegí al menos 1 estrella")
    .max(5, "Máximo 5 estrellas"),
  text: z.string().trim().min(5, "Contanos un poco más").max(1000),
  photoUrl: z.string().trim().url().optional().or(z.literal("")),
  // Campo señuelo: invisible para personas, si viene lleno es un bot.
  website: z.string().max(0).optional().or(z.literal("")),
});

export const stockNotifySchema = z.object({
  productId: z.string().min(1),
  email: z.string().trim().email("El email no es válido"),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email("El email no es válido"),
});

export const trackEventSchema = z.object({
  type: z.enum(["page_view", "view_content", "add_to_cart", "initiate_checkout"]),
  sessionId: z.string().trim().min(1).max(100),
  path: z.string().trim().max(300).optional(),
  productId: z.string().trim().max(100).optional(),
  productName: z.string().trim().max(200).optional(),
  value: z.coerce.number().int().optional(),
});

export const productSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Usá minúsculas, números y guiones")
    .max(120),
  tagline: z.string().trim().min(2).max(160),
  description: z.string().trim().min(10).max(4000),
  price: z.coerce
    .number({ message: "El precio tiene que ser un número" })
    .int("El precio no puede tener centavos")
    .positive("El precio tiene que ser mayor a cero")
    .max(100_000_000, "Precio demasiado alto"),
  // Vacío = sin precio tachado (null, para que también se pueda borrar uno ya cargado).
  // Vacío = sin valor guardado (null): el formulario usa su valor por defecto.
  mpCommissionPercent: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? null : val),
    z.coerce
      .number({ message: "La comisión tiene que ser un número" })
      .min(0, "La comisión no puede ser negativa")
      .max(100, "La comisión no puede superar el 100%")
      .nullable(),
  ),
  compareAtPrice: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? null : val),
    z.coerce
      .number({ message: "El precio anterior tiene que ser un número" })
      .int("El precio anterior no puede tener centavos")
      .positive("El precio anterior tiene que ser mayor a cero")
      .max(100_000_000, "Precio demasiado alto")
      .nullable(),
  ),
  wholesalePrice: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? null : val),
    z.coerce
      .number({ message: "El precio mayorista tiene que ser un número" })
      .int("El precio mayorista no puede tener centavos")
      .positive("El precio mayorista tiene que ser mayor a cero")
      .max(100_000_000, "Precio demasiado alto")
      .nullable(),
  ),
  costPrice: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce
      .number({ message: "El costo tiene que ser un número" })
      .int("El costo no puede tener centavos")
      .min(0, "El costo no puede ser negativo")
      .max(100_000_000, "Costo demasiado alto")
      .optional(),
  ),
  stock: z.coerce
    .number({ message: "El stock tiene que ser un número" })
    .int("El stock tiene que ser un entero")
    .min(0, "El stock no puede ser negativo")
    .max(1_000_000),
  status: z.enum(["active", "archived"]),
});

export type ProductFormValues = z.infer<typeof productSchema>;

export const promotionTierSchema = z.object({
  threshold: z.coerce
    .number({ message: "Tiene que ser un número" })
    .int("Tiene que ser un número entero")
    .positive("Tiene que ser mayor a cero"),
  percentOff: z.coerce
    .number({ message: "Tiene que ser un número" })
    .positive("Tiene que ser mayor a cero")
    .max(100, "No puede superar el 100%"),
});

export const promotionSchema = z.object({
  name: z.string().trim().min(2, "El nombre es muy corto").max(120),
  triggerType: z.enum(["quantity", "amount"]),
  active: z.boolean(),
  productIds: z.array(z.string().min(1)).min(1, "Elegí al menos un producto"),
  tiers: z
    .array(promotionTierSchema)
    .min(1, "Agregá al menos un tramo"),
});

export type PromotionFormValues = z.infer<typeof promotionSchema>;

export const couponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Muy corto")
    .max(40)
    .regex(/^[A-Za-z0-9]+$/, "Solo letras y números, sin espacios")
    .transform((v) => v.toUpperCase()),
  percentOff: z.coerce
    .number({ message: "Tiene que ser un número" })
    .positive("Tiene que ser mayor a cero")
    .max(100, "No puede superar el 100%"),
  active: z.boolean(),
});

export type CouponFormValues = z.infer<typeof couponSchema>;

// Una característica por línea de texto; se descartan líneas vacías. El
// textarea completo llega como un solo string desde el form.
export const featuresTextSchema = z
  .string()
  .max(4000)
  .optional()
  .or(z.literal(""))
  .transform((v) =>
    (v ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 20),
  );

// Una especificación por línea con formato "Etiqueta: valor" (se corta en el
// primer ":"); se descartan las líneas vacías o sin valor.
export const specsTextSchema = z
  .string()
  .max(6000)
  .optional()
  .or(z.literal(""))
  .transform((v) =>
    (v ?? "")
      .split("\n")
      .map((line) => {
        const i = line.indexOf(":");
        if (i === -1) return null;
        const label = line.slice(0, i).trim().slice(0, 60);
        const value = line.slice(i + 1).trim().slice(0, 200);
        return label && value ? { label, value } : null;
      })
      .filter((s): s is { label: string; value: string } => s !== null)
      .slice(0, 30),
  );

export const siteSettingsSchema = z.object({
  installments: z.coerce
    .number({ message: "Ingresá un número de cuotas" })
    .int("Tiene que ser un número entero")
    .min(1, "Tiene que ser al menos 1 cuota")
    .max(24, "Máximo 24 cuotas"),
  mlTaxPercent: z.coerce
    .number({ message: "Ingresá un porcentaje" })
    .min(0, "No puede ser negativo")
    .max(50, "Máximo 50%"),
});

export const orderStatuses = [
  "pending",
  "paid",
  "shipped",
  "cancelled",
  "failed",
] as const;

export const orderStatusSchema = z.enum(orderStatuses);

export const checkoutSchema = z.object({
  sessionId: z.string().trim().max(100).optional(),
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email(),
  customerPhone: z.string().trim().min(6).max(30),
  shippingAddress: z.string().trim().min(4).max(200),
  shippingCity: z.string().trim().min(2).max(100),
  shippingProvince: z.string().trim().min(2).max(100),
  shippingZip: z.string().trim().min(3).max(15),
  shippingMethod: z.enum(["correo"]).default("correo"),
  couponCode: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(40).optional(),
  ),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(50),
        variantName: z.string().optional(),
      }),
    )
    .min(1, "El carrito está vacío"),
});

export const manualSaleSchema = z.object({
  customerName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? "Venta manual" : val),
    z.string().trim().min(1).max(120),
  ),
  customerPhone: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(30).optional(),
  ),
  note: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(500).optional(),
  ),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(1000),
        variantName: z.string().optional(),
        unitPrice: z.coerce
          .number()
          .int("El precio no puede tener centavos")
          .min(0, "El precio no puede ser negativo"),
      }),
    )
    .min(1, "Agregá al menos un producto"),
});

const purchaseItemSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().trim().min(2, "El nombre es muy corto").max(160),
  quantity: z.coerce
    .number({ message: "La cantidad tiene que ser un número" })
    .int("La cantidad tiene que ser un entero")
    .positive("La cantidad tiene que ser mayor a cero"),
  unitPriceUsd: z.coerce
    .number({ message: "El precio unitario tiene que ser un número" })
    .positive("El precio unitario tiene que ser mayor a cero"),
  exchangeRate: z.coerce
    .number({ message: "La cotización tiene que ser un número" })
    .positive("La cotización tiene que ser mayor a cero"),
  taxesPesos: z.coerce.number().min(0).optional(),
  cardFeePercent: z.coerce.number().min(0).optional(),
  containerCostUsd: z.coerce.number().min(0).optional(),
  netPriceUsd: z.coerce.number().min(0).optional(),
  vatUsd: z.coerce.number().min(0).optional(),
  boxWidthM: z.coerce.number().min(0).optional(),
  boxLengthM: z.coerce.number().min(0).optional(),
  boxHeightM: z.coerce.number().min(0).optional(),
  boxCapacityUnits: z.coerce.number().int().positive().optional(),
  boxCount: z.coerce.number().int().positive().optional(),
  costPerCubicMeterUsd: z.coerce.number().min(0).optional(),
  suggestedPrice: z.coerce.number().int().positive().optional(),
  wholesalePrice: z.coerce.number().int().positive().optional(),
  referenceUrl: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().url("El link no es válido").max(500).optional(),
  ),
  imageUrl: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().url("La imagen no es válida").max(500).optional(),
  ),
});

function optionalTrimmed(max: number) {
  return z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(max).optional(),
  );
}

export const customerSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(120),
  email: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().email("El email no es válido").max(160).optional(),
  ),
  phone: optionalTrimmed(30),
  address: optionalTrimmed(200),
  city: optionalTrimmed(100),
  province: optionalTrimmed(100),
  zip: optionalTrimmed(15),
});

export const purchaseSchema = z.object({
  supplierName: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().min(1).max(160).optional(),
  ),
  // El <input type="date"> manda "yyyy-mm-dd" sin hora — parsearlo tal
  // cual con z.coerce.date() lo toma como medianoche UTC, que en Argentina
  // (GMT-3) cae el día anterior. Se ancla al mediodía UTC para que el día
  // calendario coincida sin importar la zona horaria de quien lo mira.
  purchaseDate: z.preprocess((val) => {
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      return `${val}T12:00:00Z`;
    }
    return val;
  }, z.coerce.date({ message: "Ingresá una fecha válida" })),
  transportMode: z.enum(["sea", "air"]).default("sea"),
  shippingCostUsd: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().min(0).optional(),
  ),
  depositFreightPesos: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().min(0).optional(),
  ),
  nationalTaxesPesos: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().min(0).optional(),
  ),
  items: z.array(purchaseItemSchema).min(1, "Agregá al menos un producto"),
});

export const shipmentSchema = z.object({
  orderIds: z.array(z.string().min(1)).min(1, "Elegí al menos un pedido"),
  shippingMethod: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(60).optional(),
  ),
  trackingCode: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(60).optional(),
  ),
  actualShippingCost: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.coerce.number().int().min(0).optional(),
  ),
  note: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().trim().max(500).optional(),
  ),
});

const optionalText = (max: number) =>
  z.preprocess(
    (val) => (typeof val !== "string" || val.trim() === "" ? undefined : val),
    z.string().trim().max(max, `Máximo ${max} caracteres`).optional(),
  );

export const customerStorySchema = z.object({
  customerName: z.string().trim().min(1, "Poné el nombre del cliente").max(60, "Máximo 60 caracteres"),
  location: optionalText(60),
  text: z.string().trim().min(1, "Escribí la historia").max(500, "Máximo 500 caracteres"),
  photoUrl: z.preprocess(
    (val) => (val === "" || val === null ? undefined : val),
    z.string().url("La foto no es válida").optional(),
  ),
  productId: optionalText(60),
  position: z.coerce.number().int("El orden tiene que ser un número entero").min(0).max(9999),
  published: z.boolean(),
});
