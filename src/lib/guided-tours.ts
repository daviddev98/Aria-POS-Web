export type TourSide = "top" | "bottom" | "left" | "right" | "center";

export interface GuidedTourStep {
  /** Valor del atributo data-tour="...". Si se omite, el paso se muestra centrado. */
  target?: string;
  title: string;
  description: string;
  side?: TourSide;
}

export interface PageTourDefinition {
  key: string;
  pageTitle: string;
  steps: readonly GuidedTourStep[];
}

export const GUIDED_TOURS: Readonly<Record<string, PageTourDefinition>> = {
  dashboard: {
    key: "dashboard",
    pageTitle: "Panel principal",
    steps: [
      {
        target: "sidebar-nav",
        title: "Menú de Aria",
        description:
          "Aquí tienes todos los módulos organizados en tres bloques: operación diaria (POS, facturas y caja), gestión comercial y cumplimiento SAR.",
        side: "right",
      },
      {
        target: "header-user",
        title: "Cambio de usuario y acceso rápido",
        description:
          "Puedes alternar entre Cajero, Supervisor o Administrador y saltar directo al Punto de Venta desde cualquier pantalla.",
        side: "bottom",
      },
      {
        target: "dashboard-kpis",
        title: "Indicadores del día y del mes",
        description:
          "Resume tus ventas de hoy, las ventas netas del mes (ya ajustadas por notas), el ISV débito acumulado y si tienes un turno de caja abierto.",
        side: "bottom",
      },
      {
        target: "dashboard-cai",
        title: "Semáforo de autorizaciones CAI",
        description:
          "Controla cuántos correlativos te quedan y cuántos días faltan para el vencimiento de cada CAI. Verde es saludable; amarillo o rojo avisan para renovar a tiempo.",
        side: "top",
      },
      {
        target: "dashboard-alerts",
        title: "Alertas fiscales y operativas",
        description:
          "Reúne las fechas límite de declaración ISV (día 10) y DMC (día 8), cobros vencidos y productos con stock bajo.",
        side: "top",
      },
      {
        target: "dashboard-recent",
        title: "Últimas facturas emitidas",
        description:
          "Abre cualquier comprobante para imprimirlo en tamaño carta o ticket de 80 mm, emitir notas o anularlo.",
        side: "top",
      },
    ],
  },
  pos: {
    key: "pos",
    pageTitle: "Punto de Venta (POS)",
    steps: [
      {
        target: "pos-scanner",
        title: "Escáner continuo con cámara del teléfono",
        description:
          "Convierte el teléfono en un lector de códigos de barras para minisúper: lee EAN-13, UPC y Code-128 en modo continuo con sonido beep, vincula códigos nuevos y arma la factura en segundos.",
        side: "bottom",
      },
      {
        target: "pos-catalog",
        title: "Catálogo de productos",
        description:
          "Busca por nombre o SKU, filtra por categoría y haz clic sobre un producto para agregarlo al carrito. Verás su precio, stock disponible y tarifa de ISV.",
        side: "right",
      },
      {
        target: "pos-customer",
        title: "Cliente y reglas del SAR",
        description:
          "Selecciona Consumidor Final, Obligado Tributario (RTN de 14 dígitos) o Exonerado. Si una venta a consumidor final supera L 10,000.00, Aria pedirá nombre y documento automáticamente.",
        side: "left",
      },
      {
        target: "pos-cart",
        title: "Carrito y desglose de ISV en vivo",
        description:
          "Ajusta cantidades (incluye decimales como libras) y descuentos. El cálculo de exento, exonerado, gravado 15 %, 18 % e ISV se actualiza al instante.",
        side: "left",
      },
      {
        target: "pos-payments",
        title: "Pagos mixtos y emisión",
        description:
          "Puedes combinar efectivo, tarjeta, transferencia o crédito. Al emitir, Aria asigna correlativo CAI, descuenta inventario y registra el evento en auditoría.",
        side: "top",
      },
      {
        target: "pos-drafts",
        title: "Ventas en espera (borradores)",
        description:
          "Si el cliente se demora o pierdes conexión, guarda la venta aquí localmente. Los borradores no consumen correlativo fiscal hasta que los emitas.",
        side: "bottom",
      },
    ],
  },
  facturas: {
    key: "facturas",
    pageTitle: "Facturas y Notas",
    steps: [
      {
        target: "facturas-tabs",
        title: "Documentos fiscales por tipo",
        description:
          "Alterna entre Facturas (01), Notas de Crédito (07) que restan al débito fiscal y Notas de Débito (08) que suman ajustes.",
        side: "bottom",
      },
      {
        target: "facturas-table",
        title: "Historial fiscal inmutable",
        description:
          "Ningún documento emitido se edita ni elimina. Usa «Detalle / Imprimir» para ver la factura legal, emitir notas vinculadas o anularla.",
        side: "top",
      },
    ],
  },
  "factura-detalle": {
    key: "factura-detalle",
    pageTitle: "Detalle e Impresión",
    steps: [
      {
        target: "invoice-print-controls",
        title: "Formato legal e impresión",
        description:
          "Alterna entre vista tamaño Carta y Ticket térmico de 80 mm, elige Original o Copia y presiona «Imprimir / PDF».",
        side: "bottom",
      },
      {
        target: "invoice-actions",
        title: "Notas de crédito, débito y anulación",
        description:
          "Desde una factura emitida puedes emitir Notas de Crédito (07), Notas de Débito (08) o anularla conservando su correlativo sin reutilizar.",
        side: "bottom",
      },
      {
        target: "invoice-document",
        title: "Comprobante con requisitos del SAR",
        description:
          "Incluye datos del emisor, CAI, rango autorizado, fecha límite, desglose por tarifa de ISV y el monto total en letras.",
        side: "top",
      },
    ],
  },
  caja: {
    key: "caja",
    pageTitle: "Caja y Turnos",
    steps: [
      {
        target: "caja-open-form",
        title: "Apertura de turno",
        description:
          "Cuando la caja está cerrada, inicia un turno indicando el fondo inicial de efectivo en gaveta.",
        side: "right",
      },
      {
        target: "caja-summary",
        title: "Resumen del turno activo",
        description:
          "Muestra el fondo inicial, efectivo neto cobrado, movimientos y el efectivo exacto que debe haber en caja, además del desglose por tarjeta, transferencia y crédito.",
        side: "right",
      },
      {
        target: "caja-movements",
        title: "Ingresos y retiros de efectivo",
        description:
          "Registra refuerzos de sencillo o retiros parciales durante el turno para mantener el cuadre exacto.",
        side: "top",
      },
      {
        target: "caja-arqueo",
        title: "Arqueo por denominaciones",
        description:
          "Cuenta tus billetes y monedas de Lempira (de L 500 a 5¢). Aria calcula automáticamente si la caja está cuadrada o si hay sobrante o faltante.",
        side: "left",
      },
      {
        target: "caja-history",
        title: "Historial de cierres",
        description:
          "Consulta todos los turnos cerrados previamente con su esperado, contado y diferencia.",
        side: "top",
      },
    ],
  },
  "cuentas-por-cobrar": {
    key: "cuentas-por-cobrar",
    pageTitle: "Cuentas por Cobrar",
    steps: [
      {
        target: "cxc-kpis",
        title: "Estado de tu cartera",
        description:
          "Monitorea el saldo total pendiente por cobrar, cuánto está vencido y cuántas cuentas siguen abiertas.",
        side: "bottom",
      },
      {
        target: "cxc-table",
        title: "Registro de abonos y WhatsApp",
        description:
          "Usa «Abonar» para registrar pagos parciales o totales y «Recordar por WhatsApp» para abrir un mensaje prellenado en wa.me con el saldo y fecha de vencimiento.",
        side: "top",
      },
    ],
  },
  "cuentas-por-pagar": {
    key: "cuentas-por-pagar",
    pageTitle: "Cuentas por Pagar",
    steps: [
      {
        target: "cxp-type-filter",
        title: "Filtro unificado: Corrientes y Al crédito",
        description:
          "Alterna entre todas tus obligaciones, cuentas corrientes de pago único o cuentas por pagar al crédito con plan de cuotas.",
        side: "bottom",
      },
      {
        target: "cxp-kpis",
        title: "Resumen de saldo, mora y progreso",
        description:
          "Muestra en vivo el saldo por pagar, el monto vencido, el porcentaje global completado y lo que vence en los próximos 7 días.",
        side: "bottom",
      },
      {
        target: "cxp-actions",
        title: "Búsqueda y filtro por estado",
        description:
          "Filtra por proveedor, RTN, documento o estado (vencidas, pendientes, parciales o pagadas).",
        side: "bottom",
      },
      {
        target: "cxp-table",
        title: "Progreso completado, cuotas y pagos",
        description:
          "Visualiza la barra de progreso y alertas de mora por cuota. Desde cada fila puedes registrar pagos o abrir el calendario completo de cuotas.",
        side: "top",
      },
    ],
  },
  inventario: {
    key: "inventario",
    pageTitle: "Inventario",
    steps: [
      {
        target: "inventory-filters",
        title: "Filtros y alerta de stock bajo",
        description:
          "Filtra productos por nombre, SKU, tarifa fiscal (15 %, 18 %, Exento, Exonerado) o activa «Stock bajo» para ver qué debes reabastecer.",
        side: "bottom",
      },
      {
        target: "inventory-table",
        title: "Existencias sincronizadas",
        description:
          "Las existencias se descuentan al facturar en el POS y se reingresan cuando emites una Nota de Crédito con devolución de mercadería.",
        side: "top",
      },
    ],
  },
  compras: {
    key: "compras",
    pageTitle: "Compras y DMC",
    steps: [
      {
        target: "compras-actions",
        title: "Registro de compras y exportación DMC",
        description:
          "Registra compras locales (FA-Factura u OC-Otros comprobantes) y descarga directamente el CSV de apoyo para la plantilla DMC 527-52.",
        side: "bottom",
      },
      {
        target: "compras-table",
        title: "Comprobantes listos para la DMC",
        description:
          "Aria valida el RTN de 14 dígitos sin guiones, el CAI y convierte automáticamente el número de factura al formato con plecas (001/007/01/00000001).",
        side: "top",
      },
    ],
  },
  cai: {
    key: "cai",
    pageTitle: "Semáforo CAI",
    steps: [
      {
        target: "cai-new-btn",
        title: "Registrar nueva autorización CAI",
        description:
          "Agrega nuevos rangos autorizados por el SAR para Factura (01), Nota de Crédito (07) o Nota de Débito (08).",
        side: "bottom",
      },
      {
        target: "cai-table",
        title: "Control de vigencia y bloqueo automático",
        description:
          "Supervisa el semáforo de cada CAI y activa o desactiva autorizaciones. Si el CAI activo vence o se agota, Aria bloquea automáticamente la emisión en el POS.",
        side: "top",
      },
      {
        target: "cai-config",
        title: "Parámetros fiscales configurables",
        description:
          "Ajusta el umbral de consumidor final (L 10,000.00), los porcentajes y días de alerta del semáforo y la modalidad de emisión.",
        side: "top",
      },
    ],
  },
  reportes: {
    key: "reportes",
    pageTitle: "Reportes e ISV",
    steps: [
      {
        target: "reportes-period",
        title: "Selección de período y exportaciones",
        description:
          "Elige el mes y año fiscal y descarga en CSV (compatible con Excel) el Libro de Ventas, el apoyo DMC 527-52 o el respaldo JSON interno.",
        side: "bottom",
      },
      {
        target: "reportes-isv",
        title: "Resumen mensual de ISV",
        description:
          "Consolida ventas brutas, notas de crédito, notas de débito y tu débito fiscal por tasa (15 % y 18 %), mostrando las fechas límite de declaración.",
        side: "bottom",
      },
      {
        target: "reportes-tabs",
        title: "Detalle de Libro de Ventas y DMC",
        description:
          "Revisa línea por línea los documentos del período antes de exportar tus archivos contables.",
        side: "top",
      },
    ],
  },
  auditoria: {
    key: "auditoria",
    pageTitle: "Bitácora de Auditoría",
    steps: [
      {
        target: "audit-verify",
        title: "Verificación criptográfica SHA-256",
        description:
          "Presiona «Verificar integridad» para recalcular toda la cadena de hashes y confirmar que ningún registro fiscal fue alterado ni eliminado.",
        side: "bottom",
      },
      {
        target: "audit-table",
        title: "Registro inmutable de eventos",
        description:
          "Cada factura, anulación, nota, cambio de CAI o cierre de caja queda guardado en orden secuencial con usuario y sello de tiempo.",
        side: "top",
      },
    ],
  },
  "acuerdo-739": {
    key: "acuerdo-739",
    pageTitle: "Preparación Acuerdo 739-2026",
    steps: [
      {
        target: "a739-status",
        title: "Estado de transición a Factura Electrónica",
        description:
          "Muestra que Aria sigue operando bajo CAI vigente mientras el SAR publica los protocolos técnicos oficiales del Acuerdo 739-2026.",
        side: "bottom",
      },
      {
        target: "a739-rules",
        title: "Requisitos vigentes y pendientes",
        description:
          "Resume lo que ya establece el acuerdo (CAEE, firma electrónica, transmisión en 24 h), lo que falta por publicar y te permite probar la respuesta controlada del módulo electrónico.",
        side: "top",
      },
      {
        target: "a739-catalog",
        title: "Catálogo fiscal (01 a 10)",
        description:
          "Detalla qué documentos emite Aria y cuáles están bloqueados por ley (Recibo por Honorarios 04 y Constancia de Donación 06, exclusivos de la Oficina Virtual SAR).",
        side: "top",
      },
      {
        target: "a739-json",
        title: "Vista previa JSON de facturas",
        description:
          "Elige cualquier factura emitida para inspeccionar su estructura JSON interna preparada como respaldo conforme al art. 54-A.",
        side: "top",
      },
    ],
  },
  bancos: {
    key: "bancos",
    pageTitle: "Gestión de Bancos",
    steps: [
      {
        target: "bancos-kpis",
        title: "Liquidez bancaria y partidas en tránsito",
        description:
          "Consolida el saldo total en libros de tus cuentas bancarias (cuenta contable 1102), el saldo conciliado y los depósitos o cheques pendientes de compensar.",
        side: "bottom",
      },
      {
        target: "bancos-accounts",
        title: "Cuentas bancarias de la empresa",
        description:
          "Selecciona cualquier cuenta de cheques, ahorro o planilla para consultar su libro auxiliar, registrar traspasos entre cuentas propias o conciliar contra el estado de cuenta.",
        side: "bottom",
      },
      {
        target: "bancos-tabs",
        title: "Libro Auxiliar y Conciliación Bancaria",
        description:
          "Cada movimiento muestra su asiento de partida doble (Debe/Haber) y alimenta automáticamente el Balance General y el Estado de Resultados.",
        side: "top",
      },
    ],
  },
  partidas: {
    key: "partidas",
    pageTitle: "Partidas Contables",
    steps: [
      {
        target: "partidas-kpis",
        title: "Control del Libro Diario",
        description:
          "Resume las partidas contabilizadas con cuadre Debe = Haber, los borradores pendientes de aprobación y las cuentas del Plan Contable con movimiento.",
        side: "bottom",
      },
      {
        target: "partidas-tabs",
        title: "Libro Diario y Mayorización",
        description:
          "Registra partidas de diario, ajuste, apertura o cierre usando plantillas hondureñas, revierte asientos con contra-partida y revisa el mayor por cuenta; todo se refleja en Estados Financieros.",
        side: "top",
      },
    ],
  },
  "libros-contables": {
    key: "libros-contables",
    pageTitle: "Libro Diario y Mayor",
    steps: [
      {
        target: "libros-controls",
        title: "Período, origen e impresión legal",
        description:
          "Selecciona mes o año, elige si deseas ver todos los asientos integrados o solo partidas manuales, descarga CSV o imprime directamente el Libro Diario, el Libro Mayor o ambos.",
        side: "bottom",
      },
      {
        target: "libros-kpis",
        title: "Verificación de cuadre contable",
        description:
          "Confirma la cantidad de asientos cronológicos, cuentas mayorizadas y la igualdad exacta Debe = Haber conforme al Código de Comercio de Honduras.",
        side: "bottom",
      },
      {
        target: "libros-tabs",
        title: "Libro Diario General y Libro Mayor General",
        description:
          "Alterna entre el registro cronológico del Libro Diario y las tarjetas por cuenta del Libro Mayor con saldo anterior, movimientos y saldo final listo para imprimir.",
        side: "top",
      },
    ],
  },
  "activos-fijos": {
    key: "activos-fijos",
    pageTitle: "Activo Fijo",
    steps: [
      {
        target: "af-kpis",
        title: "Propiedad, Planta y Equipo",
        description:
          "Muestra el costo histórico bruto, la depreciación acumulada en línea recta (SAR Honduras), el valor neto en libros que alimenta el Balance General y el gasto mensual actual.",
        side: "bottom",
      },
      {
        target: "af-filters",
        title: "Filtros por categoría y estado",
        description:
          "Filtra bienes por categoría SAR (edificios, vehículos, maquinaria, mobiliario, cómputo, herramientas o terrenos) y estado (activos, depreciados o bajas).",
        side: "bottom",
      },
      {
        target: "af-table",
        title: "Registro auxiliar y bajas",
        description:
          "Controla el avance de depreciación respetando el valor residual del 1 %, da de baja bienes obsoletos o vendidos y exporta el registro auxiliar en CSV.",
        side: "top",
      },
    ],
  },
  "estados-financieros": {
    key: "estados-financieros",
    pageTitle: "Estados Financieros",
    steps: [
      {
        target: "ef-controls",
        title: "Período, patrimonio y exportación",
        description:
          "Elige vista Mensual o Acumulado anual, ajusta capital social o reserva legal, exporta a CSV o imprime con formato formal NIIF para las PYMES (Honduras).",
        side: "bottom",
      },
      {
        target: "ef-kpis",
        title: "Resumen financiero y razones clave",
        description:
          "Resume activos totales con verificación de cuadre contable, resultado neto del período, patrimonio y razón de liquidez corriente.",
        side: "bottom",
      },
      {
        target: "ef-tabs",
        title: "Balance General, Resultados y Balanza",
        description:
          "Alterna entre el Estado de Situación Financiera (Sec. 4), Estado de Resultados con ISR 25 % y Reserva Legal 5 % (Sec. 5) y la Balanza de Comprobación.",
        side: "top",
      },
    ],
  },
  transporte: {
    key: "transporte",
    pageTitle: "Transporte Terrestre y Flota",
    steps: [
      {
        target: "flota-kpis",
        title: "Indicadores de flota y rendimiento",
        description:
          "Consolida unidades activas o en taller, rendimiento promedio km/galón, costo total de mantenimientos, viáticos y costos operativos por kilómetro.",
        side: "bottom",
      },
      {
        target: "flota-units",
        title: "Unidades y alertas preventivas",
        description:
          "Selecciona cualquier cabezal, trailer, camión o pick-up para filtrar su historial y monitorear alertas de mantenimiento por kilometraje.",
        side: "bottom",
      },
      {
        target: "flota-tabs",
        title: "Mantenimientos, Viajes/Viáticos y Rendimiento",
        description:
          "Gestiona órdenes de taller, registra rutas con combustible y viáticos, ingresa gastos operativos sueltos y compara el rendimiento y margen neto por unidad.",
        side: "top",
      },
    ],
  },
  configuracion: {
    key: "configuracion",
    pageTitle: "Configuración",
    steps: [
      {
        target: "cfg-kpis",
        title: "Estado general del sistema",
        description:
          "Muestra la empresa emisora activa, cuántos módulos y paneles están visibles, los usuarios habilitados y el régimen fiscal vigente.",
        side: "bottom",
      },
      {
        target: "cfg-tabs",
        title: "Parámetros, Mapa de Módulos y Usuarios",
        description:
          "Alterna entre los parámetros generales del app, el mapa interactivo para mostrar u ocultar paneles completos o parciales y el directorio de usuarios listo para autenticación real.",
        side: "bottom",
      },
      {
        target: "cfg-general-form",
        title: "Datos de empresa, SAR y preferencias",
        description:
          "Actualiza RTN, razón social, umbrales del semáforo CAI, parámetros contables y preferencias de interfaz como el botón rápido POS o las guías automáticas.",
        side: "top",
      },
    ],
  },
};

/**
 * Mapea una ruta de Next.js (pathname) a su clave de recorrido guiado.
 */
export function resolveTourKeyForPathname(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (normalized === "/") return "dashboard";
  if (normalized === "/pos") return "pos";
  if (normalized === "/facturas") return "facturas";
  if (normalized.startsWith("/facturas/")) return "factura-detalle";
  if (normalized === "/caja") return "caja";
  if (normalized === "/cuentas-por-cobrar") return "cuentas-por-cobrar";
  if (normalized === "/cuentas-por-pagar") return "cuentas-por-pagar";
  if (normalized === "/inventario") return "inventario";
  if (normalized === "/compras") return "compras";
  if (normalized === "/cai") return "cai";
  if (normalized === "/reportes") return "reportes";
  if (normalized === "/auditoria") return "auditoria";
  if (normalized === "/acuerdo-739-2026") return "acuerdo-739";
  if (normalized === "/bancos") return "bancos";
  if (normalized === "/partidas") return "partidas";
  if (normalized === "/libros-contables") return "libros-contables";
  if (normalized === "/activos-fijos") return "activos-fijos";
  if (normalized === "/estados-financieros") return "estados-financieros";
  if (normalized === "/transporte") return "transporte";
  if (normalized === "/configuracion") return "configuracion";

  return null;
}

export function getTourForPathname(pathname: string): PageTourDefinition | null {
  const key = resolveTourKeyForPathname(pathname);
  if (!key) return null;
  return GUIDED_TOURS[key] ?? null;
}
