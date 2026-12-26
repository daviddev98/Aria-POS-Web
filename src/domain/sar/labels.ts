/**
 * Textos y rótulos fiscales configurables para documentos impresos y reportes.
 * Acuerdo 481-2017 y Acuerdo 739-2026 (Honduras).
 */
export const SAR_INVOICE_LABELS = {
  documentTitles: {
    "01": "FACTURA",
    "07": "NOTA DE CRÉDITO",
    "08": "NOTA DE DÉBITO",
  },
  totals: {
    discountsAndRebates: "Descuentos y rebajas otorgados",
    subtotal: "Subtotal",
    exoneratedAmount: "Importe exonerado",
    exemptAmount: "Importe exento",
    zeroRateAmount: "Importe gravado tasa cero (0 %)",
    taxableBase15: "Importe gravado 15 %",
    taxableBase18: "Importe gravado 18 %",
    isv15: "ISV 15 %",
    isv18: "ISV 18 %",
    totalToPay: "Total a pagar",
    totalInWords: "Son",
  },
  copies: {
    original: "Original: Cliente",
    copy: "Copia: Obligado Tributario Emisor",
  },
  exoneration: {
    exemptPurchaseOrder: "N.º Orden de Compra Exenta",
    exoneratedCertificate: "N.º Constancia Registro de Exonerados",
    sagRegistry: "N.º Registro de la SAG",
  },
  cancelledWatermark: "ANULADA",
  demoDisclaimer: "DEMO - documento sin validez fiscal",
  electronicGraphicLegend739:
    "Este documento es una representación gráfica del Documento Fiscal Electrónico, emitida únicamente para facilitar la lectura de su contenido pero que no lo sustituye",
} as const;
