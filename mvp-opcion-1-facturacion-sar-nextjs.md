# Prompt para Cursor: MVP demo de Facturación y Punto de Venta para MIPYMES con cumplimiento del SAR (Honduras)

> Copia todo el bloque siguiente y pégalo en Cursor (modo Agent). Está pensado para un proyecto nuevo y vacío.

---

## 1. Rol y objetivo

Actúa como un **ingeniero de software senior / staff** con experiencia en sistemas fiscales y de punto de venta en Latinoamérica. Vas a construir desde cero un **MVP demo funcional** de un sistema de **Facturación y Punto de Venta (POS) para MIPYMES de Honduras**, que cumpla el **Régimen de Facturación vigente (Acuerdo 481-2017 y sus reformas)** y quede **preparado para la factura electrónica del Acuerdo 739-2026** sin inventar especificaciones que el SAR todavía no ha publicado.

El resultado debe:
- Funcionar **de inmediato** con datos semilla realistas de Honduras (sin configurar servicios externos).
- Verse como un producto profesional usando **shadcn/ui**.
- Tener la **lógica fiscal aislada en un dominio puro**, cubierta por **pruebas unitarias con Vitest** que pasen todas.
- Servir como demo comercial: un flujo claro de venta → validación → emisión → impresión → notas → cierre de caja → reportes.

Trabaja por fases (sección 12) y al final ejecuta lint, typecheck, pruebas y build hasta que todo pase.

---

## 2. Stack y dependencias

- **Next.js (App Router)** con **TypeScript en modo strict** (incluye noUncheckedIndexedAccess si es viable).
- **Tailwind CSS** + **shadcn/ui** (Button, Card, Table, Dialog, Sheet, Form, Input, Select, Badge, Tabs, Alert, AlertDialog, DropdownMenu, Popover, Calendar, Tooltip, Sonner/Toast, Separator, Skeleton).
- **Zod** para validar entradas (formularios, Server Actions / Route Handlers) y los esquemas de configuración fiscal.
- **react-hook-form** + **@hookform/resolvers/zod** para formularios.
- **Persistencia local sin configuración: Prisma + SQLite** (archivo prisma/dev.db). Incluye prisma/seed.ts y scripts para crear y sembrar la base automáticamente.
- **Dinero:** guarda todos los montos como **enteros en centavos** (Int en SQLite) y haz la aritmética en el dominio con enteros (o bigint si hay riesgo de desbordar). Si usas una librería decimal (por ejemplo decimal.js), úsala solo dentro del dominio. **Nunca uses number de punto flotante para calcular dinero o ISV.**
- **Vitest** para pruebas unitarias (+ @vitest/coverage-v8). Opcional: Testing Library para componentes críticos.
- **PDF / impresión:** vista imprimible con CSS @media print (tamaño carta y ticket de 80 mm). Si generas PDF en servidor, usa una librería mantenida (por ejemplo @react-pdf/renderer); si no, basta con "Imprimir / Guardar como PDF" del navegador.
- **Exportaciones:** CSV generado en el dominio/aplicación (UTF-8 con BOM para que Excel abra bien los acentos). XLSX opcional con una librería mantenida.
- Gestor de paquetes: **pnpm** (deja también instrucciones para npm).
- Calidad: ESLint (config de Next + reglas de TypeScript), Prettier, y scripts lint, typecheck, test, test:coverage, db:seed, db:reset.

---

## 3. Reglas regulatorias y de dominio (SAR Honduras)

> Usa **solo** estas reglas. Si algo no aparece aquí, márcalo como configurable y documéntalo en el README; **no inventes requisitos, códigos ni endpoints del SAR**.

### 3.1 Numeración correlativa (Acuerdo 481-2017, arts. 10, 25, 27, 29 y 33)
- Todo documento fiscal lleva un correlativo de **16 dígitos** con formato **NNN-NNN-NN-NNNNNNNN**.
  - Primeros 3 dígitos: **establecimiento** (la casa matriz usa 000).
  - Siguientes 3 dígitos: **punto de emisión**.
  - Siguientes 2 dígitos: **tipo de documento**.
  - Últimos 8 dígitos: **correlativo**, que inicia en 00000001. Al llegar a 99999999 se reinicia.
  - Los tres primeros grupos forman el "identificador del documento".
- Ejemplo: 000-001-01-00000001.
- En la plantilla de la DMC el mismo número se escribe con plecas: 001/007/01/00000001. El exportador de la DMC debe usar **plecas**; la factura impresa usa **guiones**.

### 3.2 Códigos de tipo de documento (verificados en el Acuerdo 481-2017)

| Código | Documento | Uso en el MVP |
|---|---|---|
| 01 | Factura | Sí, documento principal |
| 02 | Factura Prevalorada | No (solo catálogo) |
| 03 | Ticket | No (solo catálogo) |
| 04 | Recibo por Honorarios Profesionales | **Prohibido emitir** (ver 3.9) |
| 05 | Boleta de Compra | No (solo catálogo; puede aparecer en compras registradas) |
| 06 | Constancia de Donación | **Prohibido emitir** (ver 3.9) |
| 07 | Nota de Crédito | Sí |
| 08 | Nota de Débito | Sí |
| 09 | Guía de Remisión | Opcional (fase posterior) |
| 10 | Comprobante de Retención | Opcional (fase posterior) |

### 3.3 CAI (Clave de Autorización de Impresión)
- Es una serie **alfanumérica** generada por el SAR.
- Formato usado por el SAR (ejemplo oficial de la ayuda de la DMC, agosto 2026): **19AB25-ED1000-1D76E0-632D08-14ACAF-9D**, es decir, **6 grupos: 6-6-6-6-6-2 caracteres, separados por guiones** (32 caracteres alfanuméricos + 5 guiones = 37 caracteres; la DMC indica "longitud máxima de treinta y siete (37) caracteres" y "separada por guiones").
- Validación: regex ^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{2}$ (normaliza a mayúsculas y quita espacios antes de validar). Como el reglamento solo dice "alfanumérica", deja el patrón en configuración por si el SAR cambia el formato.
- Cada **autorización (CAI)** se guarda por **tipo de documento y punto de emisión**, con: CAI, rango inicial, rango final, fecha límite de emisión y estado.
- **Plazo de utilización:** la autorización tiene un plazo máximo de **un (1) año**; los documentos **pierden validez y no pueden usarse** cuando vence el plazo autorizado (art. 62).
- **Bloqueos obligatorios al emitir:**
  - CAI vencido (fecha de emisión posterior a la fecha límite): bloquear.
  - Correlativo fuera del rango autorizado o rango agotado: bloquear.
  - No existe CAI activo para ese tipo de documento y punto de emisión: bloquear.
- **Semáforo de CAI** (umbrales configurables, por defecto):
  - Verde: más de 20 % del rango disponible y más de 30 días para vencer.
  - Amarillo: 20 % o menos del rango disponible, o 30 días o menos para vencer.
  - Rojo: 5 % o menos del rango, o 7 días o menos para vencer.
  - Bloqueado: vencido o agotado.

### 3.4 Requisitos de la factura (arts. 10 y 11)

**Formato (art. 10):**
1. Datos del emisor: RTN; nombres y apellidos, razón o denominación social (el comerciante individual puede usar su nombre comercial registrado); nombre comercial; dirección de la casa matriz y del establecimiento del punto de emisión; teléfono; correo electrónico.
2. Denominación del documento: "Factura".
3. CAI.
4. Fecha límite de emisión vigente.
5. Rango autorizado vigente.
6. Destino de los ejemplares: "Original: Cliente" y "Copia: Obligado Tributario Emisor" (esta obligación **no aplica** a documentos emitidos por Sistemas de Autorización de Emisión Electrónica ni por la Oficina Virtual, según el Acuerdo 739-2026).
7. Número correlativo de 16 dígitos.
8. Datos del adquirente exonerado: número correlativo de la Orden de Compra Exenta; número correlativo de la Constancia del Registro de Exonerados; número identificativo del Registro de la SAG.
9. Datos de la imprenta (solo facturas preimpresas): nombre, RTN y número de certificado del Registro Fiscal de Imprentas. En el MVP aplica solo si la modalidad configurada es "imprenta".

**Al momento de emitir (art. 11):**
- **Venta a obligados tributarios que requieren sustentar crédito fiscal, costos o gastos:** nombre o razón social del cliente; RTN del cliente; fecha de emisión; descripción detallada; cantidad; valor unitario; discriminación de valores exentos, exonerados y gravados con alícuota cero cuando corresponda; subtotales sujetos a impuesto discriminados por tarifa; impuestos discriminados por tarifa; denominación literal "Lempira" o símbolo "L"; **importe total en números y letras**.
- **Venta a consumidor final:** nombre y apellidos, número de identificación **o** la leyenda **"CONSUMIDOR FINAL"** (salvo la regla de L 10,000); descripción; cantidad; valor unitario; discriminación de exentos, exonerados y alícuota cero; impuestos por tarifa; "Lempira" o "L"; importe total; fecha de emisión.
- **Regla de L 10,000:** cuando la venta a consumidor final **exceda** diez mil lempiras (**L 10,000.00**), deben consignarse obligatoriamente los datos del cliente: nombres y apellidos, y el tipo y número de documento de identificación en el espacio del RTN. (El monto puede ser modificado por el SAR mediante acuerdo, así que déjalo **configurable**.) Implementa la comparación como **estrictamente mayor que** L 10,000.00; exactamente L 10,000.00 no obliga.
- Si se factura en otra moneda, debe indicarse la tasa de cambio vigente a la fecha de emisión. El MVP opera en **Lempiras**; deja el campo de moneda y tasa preparado pero no obligatorio.
- **Ventas a obligados tributarios exonerados (art. 11.4):** debe consignarse el número correlativo de la Orden de Compra Exenta, el de la Constancia del Registro de Exonerados **o** el número identificativo del Registro Único de Personas Naturales del Sector Agroindustrial, según corresponda. El sistema debe **exigir al menos uno** de estos datos cuando la factura tenga importe exonerado.
- Exportaciones de mercancías gravadas: factura con **tasa cero** (art. 12). Modélalo como tratamiento fiscal TASA_CERO, separado de exento y exonerado.

**Desglose que debe mostrar la factura (totales):**
- Descuentos y rebajas otorgados
- Subtotal
- Importe exonerado
- Importe exento
- Importe gravado 15 %
- Importe gravado 18 %
- ISV 15 %
- ISV 18 %
- Total a pagar
- Total en letras

(El reglamento exige discriminar estos valores; los rótulos exactos de cada línea pueden variar, así que déjalos en un archivo de textos.)

### 3.5 RTN
- El RTN es **numérico de 14 dígitos**, sin guiones (la ayuda de la DMC exige "catorce (14) caracteres" y "no debe incluir guiones").
- Validación del MVP: exactamente 14 dígitos después de quitar guiones y espacios. **No existe un dígito verificador público**, así que no inventes uno. La validación de existencia o estado (activo, suspendido, cancelado) solo la hace el SAR; en el MVP se valida únicamente el formato.

### 3.6 ISV (Impuesto Sobre Ventas)
- **Tasa general: 15 %.**
- **18 %:** importación o venta de cerveza, aguardiente, licor compuesto y otras bebidas alcohólicas, y cigarrillos; boletos de transporte aéreo nacional e internacional.
- **0 %:** exportaciones (incluidos regímenes especiales y de fomento a las exportaciones).
- Tratamientos por línea de producto: GRAVADO_15, GRAVADO_18, EXENTO, EXONERADO, TASA_CERO.
- Cálculo: ISV por tasa = redondeo a centavos de (base gravada de esa tasa × tasa). Redondeo **half-up** sobre centavos, aplicado **por tasa sobre el total de la base** (no línea por línea), y documenta esta decisión. Los precios pueden configurarse como "ISV incluido" o "ISV no incluido"; si incluyen ISV, extrae la base con aritmética entera y ajusta el centavo para que base + ISV = total.
- Descuentos por línea: se aplican antes de calcular la base.
- Declaración y pago del ISV: dentro de los **primeros diez (10) días calendario** del mes siguiente.

### 3.7 Notas de crédito, notas de débito y anulación
- **Nota de crédito (código 07):** documento complementario vinculado a un comprobante fiscal que respalda un ajuste contable y permite **anular operaciones, aceptar devoluciones y conceder descuentos posteriores** a la emisión (art. 4, definición 32). Requisitos al emitir (art. 26): nombre o razón social del adquirente; RTN del adquirente; datos del comprobante que la origina (**CAI, número correlativo y fecha de emisión**); motivo; importe total en letras y números; discriminación de impuestos por tarifa; nombre e identificación de quien recibe; fecha de emisión; "Lempira" o "L"; unidades.
- **Nota de débito (código 08):** documento complementario vinculado a un comprobante fiscal que respalda un ajuste (art. 4, definición 31). Requisitos al emitir (art. 28): nombre o razón social del adquirente; RTN; datos del comprobante (CAI, número correlativo, fecha); motivo; importe total literal y numeral; fecha; descripción; "Lempira" o "L"; unidades.
- Cada tipo de nota tiene **su propio CAI y su propio rango**.
- Reglas del MVP: una nota siempre referencia una factura emitida; la suma de notas de crédito sobre una factura no puede superar el total de esa factura (incluidas notas previas); las notas de crédito **restan** de las ventas y del débito fiscal del período; las notas de débito **suman**.
- **Anulación (art. 41):** un documento impreso con errores se anula consignando la leyenda **"ANULADA"** y se conserva el original y la copia en orden cronológico. En el MVP, anular **no borra** el documento: cambia su estado a ANULADO, conserva el correlativo (no se reutiliza) y registra el evento en la bitácora.
- **No utilizados (art. 42):** cuando vence la autorización u ocurren otros eventos, los documentos no utilizados se comunican al SAR dentro de los **primeros diez (10) días hábiles del mes siguiente**. El MVP solo debe **mostrar un aviso** con el rango no utilizado; no envía nada al SAR.

### 3.8 Requisitos técnicos del software (art. 53, sistemas computarizados)
El sistema de facturación debe estar integrado al menos a un sistema contable o de inventarios; contar con mecanismos de seguridad y controles de auditoría; garantizar la persistencia y disponibilidad inmediata de la información actual e histórica; y poder generar archivos para trasladarlos al SAR. Por eso el MVP incluye **inventario básico**, **bitácora de auditoría** y **exportaciones**.

### 3.9 Acuerdo 739-2026 (publicado el 7 de diciembre de 2026, La Gaceta No. 37,314; vigente desde el 6 de enero de 2027)

**Lo que ya está en la norma:**
- Define la **facturación electrónica** como el medio de autoimpresor llamado **Sistemas de Autorización de Emisión Electrónica**, donde los sistemas del obligado tributario interactúan con los del SAR mediante **API** para crear, transmitir, autorizar, emitir y resguardar documentos fiscales electrónicos (arts. 4 y 54).
- Todo documento fiscal electrónico debe llevar la **Firma Electrónica Avanzada** del emisor y el **Código de Autorización de Emisión Electrónica (CAEE)** (art. 35-A). El algoritmo del CAEE lo definirá el SAR en protocolos aprobados por acuerdo.
- Con sistema propio, el obligado tributario genera la firma y el CAEE; con un **Prestador de Servicios de Emisión (PSE)**, la firma sigue siendo la del obligado y el CAEE lo genera el PSE (art. 54).
- Transmisión al SAR dentro del plazo de los protocolos, **máximo 24 horas** después de la emisión. Solo son válidos los documentos **recibidos y procesados** por el SAR (arts. 39 y 54).
- **Representación gráfica** (art. 35-B): lleva los requisitos del documento, el CAEE y una **URL** de consulta en el portal del SAR, y la leyenda: *"Este documento es una representación gráfica del Documento Fiscal Electrónico, emitida únicamente para facilitar la lectura de su contenido pero que no lo sustituye"*.
- **Documento Electrónico de Anulación** (art. 41): incluye número correlativo, datos y RTN del emisor, CAI y CAEE del documento anulado, fecha y firma electrónica avanzada; se transmite en máximo 24 horas.
- Requisitos del software (art. 54-A): integración con al menos un sistema contable o de inventarios; seguridad y controles de auditoría; persistencia y disponibilidad inmediata de información actual e histórica; **capacidad de generar archivos JSON** para almacenarlos y trasladarlos al SAR por servicios web; emitir con todos los requisitos; informar si tiene pago electrónico.
- Los protocolos técnicos (art. 58) definirán plazos, catálogos, **formato JSON y JSON Schema**, uso del certificado de firma y generación del CAEE.
- Incorporación **gradual** (art. 57): el SAR debe aprobar otro acuerdo que establezca la obligación, y puede hacer pilotos. Mientras tanto, **se sigue facturando con CAI**.
- **Recibos por Honorarios Profesionales y Constancias de Donación** deben emitirse **exclusivamente por la Oficina Virtual del SAR** (arts. 47 y 53-A), desde el 6 de enero de 2027.

**Lo que todavía NO ha publicado el SAR** (déjalo pendiente y configurable):
- El acuerdo que obliga a emitir documentos electrónicos, el calendario por tipo de contribuyente y la lista del piloto.
- El JSON Schema oficial, los catálogos, el algoritmo del CAEE, los endpoints de la API, el plazo exacto de transmisión y el formato del CAEE y de la URL.

**Consecuencias para el MVP:**
1. **Prohibido emitir Recibos por Honorarios Profesionales (04) y Constancias de Donación (06).** No deben existir pantallas, acciones ni funciones de dominio que los emitan. Si se intenta, el dominio lanza un error de negocio claro: "Este documento solo puede emitirse en la Oficina Virtual del SAR (Acuerdo 739-2026)".
2. No inventes endpoints, esquemas ni algoritmos del SAR. La preparación para la factura electrónica se hace con un **patrón Strategy/Adapter** (sección 4.3).
3. El modo CAI sigue siendo el modo activo por defecto.

### 3.10 DMC (Declaración Mensual de Compras, formulario 527)
- Es informativa; la presentan los obligados a declarar ISV clasificados como Grandes y Medianos Contribuyentes (y otros casos). Plazo: **primeros ocho (8) días calendario** del mes siguiente.
- Plantilla con tres hojas. Hoja **527-52 "Detalle de Compras Locales y Otros Comprobantes de Pago"**, campo 600 "Clase de documento": FA-Factura u OC-Otros comprobantes de pago.
- Para FA-Factura, campos **obligatorios**: 200-RTN (proveedor, 14 caracteres sin guiones), 7-CAI (máximo 37 caracteres, separado por guiones), 8-N.º de documento (establecimiento/punto de emisión/tipo de documento/correlativo) con plecas (ejemplo 001/007/01/00000001), 900-Fecha de emisión (DD/MM/AAAA), 100-Fecha contable (DD/MM/AAAA).
- Campos **opcionales**: 140-N.º OCE, 110-Importe exento, 130-N.º de resolución, 120-Importe exonerado, 1511-Importe base 15 %, 1611-Importe base 18 %, 270-Monto al costo, 280-Monto al gasto, 290-Valor no deducible.
- Para OC-Otros comprobantes de pago, obligatorios: 200-RTN, 71-N.º de documento, 900-Fecha de emisión, 100-Fecha contable; los opcionales son los mismos montos.
- Todos los campos se manejan como **texto**; fechas DD/MM/AAAA. La estructura puede cambiar, así que define las columnas en un archivo de configuración versionado.
- El MVP **no presenta** la DMC ante el SAR: genera un **archivo de apoyo** (CSV) con estas columnas para copiarlo a la plantilla oficial.

---

## 4. Arquitectura y estructura de carpetas

Arquitectura limpia con el dominio fiscal **puro** (sin Next.js, sin Prisma, sin React, sin Date.now() oculto: la fecha actual se inyecta).

~~~
src/
  domain/
    sar/
      money.ts                 # Money en centavos (enteros), suma, resta, multiplicación por cantidad, redondeo half-up, formato L
      rtn.ts                   # normalización y validación de RTN (14 dígitos)
      cai.ts                   # validación de formato de CAI, normalización
      cai-authorization.ts     # estado de una autorización: vigente, por vencer, agotada, vencida; semáforo
      document-number.ts       # formateo/parseo NNN-NNN-NN-NNNNNNNN y variante con plecas para DMC
      document-types.ts        # catálogo de códigos 01..10 y reglas de emisión permitida
      tax.ts                   # tratamientos fiscales, tasas, cálculo de ISV por tasa
      invoice-calculator.ts    # totales, desglose exonerado/exento/gravado 15/18, descuentos
      invoice-rules.ts         # validaciones pre-emisión (consumidor final > L 10,000, exonerados, RTN, etc.)
      credit-debit-notes.ts    # reglas y efecto de notas de crédito/débito
      amount-in-words.ts       # monto en letras en español (Lempiras)
      dates.ts                 # fechas fiscales en zona America/Tegucigalpa, vencimientos ISV/DMC
      audit.ts                 # tipos de eventos y hash encadenado de la bitácora
      errors.ts                # errores de dominio tipados
    sales/                     # caja, pagos mixtos, cuentas por cobrar (reglas puras)
    inventory/                 # reglas de existencias
  application/
    ports/                     # interfaces: repositorios, reloj, FiscalEmitterAdapter
    use-cases/                 # emitirFactura, anularFactura, emitirNotaCredito, emitirNotaDebito, abrirCaja, cerrarCaja, registrarCompra, exportarDmc, exportarLibroVentas...
    dto/                       # esquemas Zod de entrada/salida
  infrastructure/
    db/                        # Prisma client y repositorios SQLite
    fiscal/
      fiscal-emitter.ts        # interfaz FiscalEmitterAdapter
      cai-local-adapter.ts     # implementación activa (CAI)
      sar-electronic-invoice-adapter.ts  # stub preparado para 739-2026
      electronic-document-mapper.ts      # borrador de JSON interno, NO oficial
    audit/                     # persistencia append-only de la bitácora
    export/                    # CSV
  app/                         # rutas App Router, Server Actions / Route Handlers
  components/
    ui/                        # shadcn/ui
    pos/ invoices/ notes/ cai/ cash/ receivables/ purchases/ reports/ audit/ layout/
  lib/                         # utilidades de UI, formato de moneda y fechas
prisma/
  schema.prisma
  seed.ts
tests/ o junto a cada archivo *.test.ts
~~~

### 4.1 Reglas de dependencia
- domain no importa nada de application, infrastructure, app ni components.
- application depende solo de domain y de ports.
- infrastructure implementa los ports.
- La UI llama a Server Actions que validan con Zod y delegan en casos de uso.

### 4.2 Modelo de datos mínimo (Prisma)
Company (emisor), Establishment, EmissionPoint, CaiAuthorization (tipo de documento, punto, CAI, rango desde/hasta, siguiente correlativo, fecha límite, estado), Customer, Product (tratamiento fiscal, precio, ISV incluido o no, existencia), Invoice, InvoiceLine, InvoiceTaxSummary, CreditNote, DebitNote, NoteLine, CashSession, Payment (método, monto, referencia), Receivable, ReceivablePayment, Purchase, Supplier, AuditLogEntry (secuencia, tipo, entidad, payload, hash anterior, hash, fecha, usuario), User (roles demo: cajero, supervisor, administrador).

Reglas de persistencia:
- La asignación del correlativo se hace dentro de una **transacción** que incrementa el siguiente correlativo de la autorización, para evitar duplicados.
- Un documento emitido **no se edita ni se borra**; solo cambia de estado mediante eventos.
- Guarda en cada documento una **copia (snapshot)** de los datos del emisor, del cliente y del CAI usados al emitir.

### 4.3 Patrón Strategy/Adapter para la emisión fiscal
~~~ts
// src/application/ports/fiscal-emitter.ts
export interface FiscalEmitterAdapter {
  readonly mode: "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";
  issue(document: FiscalDocumentDraft): Promise<FiscalEmissionResult>;
  cancel(document: IssuedFiscalDocument, reason: string): Promise<FiscalCancellationResult>;
}
~~~
- **CaiLocalAdapter (activo):** valida CAI, rango y fecha límite; asigna el correlativo; marca el documento como EMITIDO.
- **SarElectronicInvoiceAdapter (stub):** implementa la interfaz, pero devuelve un error controlado "Pendiente: el SAR no ha publicado los protocolos técnicos del Acuerdo 739-2026". Incluye un ElectronicDocumentMapper que produce un **JSON interno de borrador** con los campos que el acuerdo ya exige (datos del documento según su tipo, firma electrónica avanzada, CAEE, URL de consulta), claramente marcado como NO_OFICIAL. No incluyas URLs ni endpoints del SAR.
- Selección del adaptador por configuración (FISCAL_MODE), por defecto CAI_LOCAL.

### 4.4 Bitácora inmutable de auditoría fiscal
- Registro **append-only** de eventos: emisión, anulación, nota de crédito, nota de débito, alta/cambio de CAI, apertura/cierre de caja, cambios de configuración fiscal.
- Cada entrada guarda hash = SHA-256(hashAnterior + secuencia + tipo + payloadCanonico + fecha).
- Una función verifyAuditChain() detecta alteraciones. No expongas acciones para editar o borrar entradas.

---

## 5. Módulos del MVP y funcionalidades de valor agregado

1. **Panel principal (Dashboard):** ventas del día y del mes, ISV débito del mes, semáforo de CAI por tipo de documento, alertas (CAI por vencer o agotarse, cuentas por cobrar vencidas, próximos vencimientos de ISV y DMC), estado de caja.
2. **POS rápido:** búsqueda por nombre o código, carrito, cantidades, descuentos por línea o globales, selección de cliente (consumidor final, con RTN, exonerado), cálculo en vivo del desglose de ISV, **pagos mixtos** (efectivo, tarjeta, transferencia) con cálculo de cambio, **borradores / ventas en espera** guardados localmente para seguir vendiendo si se cae la conexión (los borradores **no** consumen correlativo ni son documentos fiscales hasta emitirse).
3. **Semáforo de CAI con bloqueo automático:** pantalla de configuración de autorizaciones por tipo de documento y punto de emisión; indicadores verde/amarillo/rojo/bloqueado; bloqueo de emisión si el CAI venció o el rango se agotó.
4. **Validaciones pre-emisión:** RTN de 14 dígitos cuando aplica; datos del cliente si la venta a consumidor final excede L 10,000.00; datos de exoneración cuando hay importe exonerado; CAI vigente; rango disponible; prohibición de documentos 04 y 06. Muestra los errores junto al campo correspondiente, en español.
5. **Factura imprimible con formato legal:** todos los requisitos de 3.4, desglose completo, total en letras, "Original: Cliente" / "Copia: Obligado Tributario Emisor", marca de agua "ANULADA" si corresponde, y vistas carta y ticket de 80 mm. Incluye la leyenda "DEMO - documento sin validez fiscal" en los datos semilla.
6. **Notas de crédito y débito vinculadas:** desde el detalle de una factura, crear nota con motivo, líneas o monto, referencia al CAI, correlativo y fecha de la factura; control de saldo acreditable; efecto en reportes.
7. **Anulación de documentos:** con motivo obligatorio y confirmación; conserva el correlativo.
8. **Cierre de caja por turno:** apertura con fondo inicial, registro de ventas por método de pago, retiros/ingresos de efectivo, arqueo con conteo por denominación de lempiras, diferencia (sobrante/faltante), cierre con resumen imprimible.
9. **Cuentas por cobrar:** ventas al crédito, saldo por cliente, vencimientos, abonos, y botón **"Recordar por WhatsApp"** que abre https://wa.me/<telefono>?text=<mensaje codificado> con un mensaje prellenado (no envía nada automáticamente).
10. **Inventario básico:** existencias por producto, descuento al emitir factura, reingreso al aceptar devoluciones por nota de crédito, alerta de stock bajo.
11. **Registro de compras:** proveedor (RTN), CAI, número de documento, fechas de emisión y contable, clase de documento (FA/OC), importes exento, exonerado, base 15 %, base 18 %, ISV, OCE y resolución.
12. **Reportes y exportaciones:**
    - **Libro de ventas** del período (facturas, notas de crédito y débito, anuladas) con desglose por tratamiento fiscal, exportable a CSV.
    - **Resumen mensual de ISV** (débito fiscal por tasa, menos notas de crédito) con fecha límite de declaración.
    - **Archivo de apoyo para la DMC** (hoja 527-52) con las columnas de 3.10 y números de documento con plecas.
    - **Exportación JSON interna** de documentos del período, como preparación para el requisito de "archivos tipo JSON" (marcada como no oficial).
13. **Bitácora de auditoría:** listado filtrable y botón "Verificar integridad".
14. **Preparación 739-2026:** pantalla informativa que explica el modo actual (CAI), lo que exige el acuerdo y lo que falta publicar; muestra el JSON borrador de un documento.

Interfaz en **español**, moneda **L** con formato hondureño (L 10,407.50), fechas DD/MM/AAAA, zona horaria America/Tegucigalpa.

---

## 6. Datos semilla (demo lista para usar)

- Empresa demo: "Distribuidora La Ceiba, S. de R.L." (nombre ficticio), RTN ficticio de 14 dígitos, dirección en Tegucigalpa, teléfono y correo ficticios. Establecimiento 000, punto de emisión 001.
- Autorizaciones CAI ficticias con el formato XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX para Factura (01), Nota de Crédito (07) y Nota de Débito (08). Incluye a propósito: una vigente con rango amplio, una con poco rango restante (amarillo/rojo) y una vencida, para demostrar el semáforo y el bloqueo.
- 25 a 40 productos típicos: abarrotes, ferretería, bebidas alcohólicas y cigarrillos (18 %), algunos productos exentos (marcados como configurables) y productos para venta exonerada.
- Clientes: consumidor final, clientes con RTN, un cliente exonerado con número de OCE y constancia.
- Ventas históricas del mes anterior y del actual, incluyendo una venta a consumidor final mayor a L 10,000, una factura anulada, una nota de crédito y una nota de débito.
- Compras de varios proveedores para la DMC, sesiones de caja cerradas y una abierta, cuentas por cobrar con vencimientos.
- Usuarios demo: cajero, supervisor, administrador (sin autenticación real; selector de usuario para la demo).

---

## 7. Plan estricto de pruebas unitarias (Vitest)

Crea estas suites y **ejecuta pnpm test hasta que todas pasen**. Prueba funciones puras del dominio; para casos de uso usa repositorios en memoria.

1. **money.test.ts**: sumas y restas exactas en centavos; 0.1 + 0.2 no produce errores; multiplicación por cantidad decimal (por ejemplo 1.5 kg) con redondeo half-up; formato L 1,234.50; rechazo de montos negativos donde no correspondan.
2. **cai.test.ts**: acepta 19AB25-ED1000-1D76E0-632D08-14ACAF-9D; acepta minúsculas y las normaliza; rechaza grupos de largo incorrecto, caracteres no alfanuméricos, falta de guiones y longitud mayor a 37.
3. **cai-authorization.test.ts**: vigente; vence hoy (permitido el mismo día de la fecha límite); vencido ayer (bloquea); correlativo igual al rango final (permitido); siguiente al rango final (bloquea, rango agotado); semáforo verde/amarillo/rojo/bloqueado con umbrales por defecto y personalizados.
4. **document-number.test.ts**: formatDocumentNumber("000","001","01",1) === "000-001-01-00000001"; relleno con ceros; correlativo 99999999; rechazo de correlativo 0, negativo o mayor a 99999999; rechazo de establecimiento o punto que no tengan 3 dígitos y tipo que no tenga 2; conversión a formato DMC con plecas 001/007/01/00000001; parseo inverso.
5. **document-types.test.ts**: códigos 01 a 10 correctos; 04 y 06 lanzan el error de "solo Oficina Virtual"; tipos no implementados no se pueden emitir.
6. **rtn.test.ts**: 14 dígitos válido; con guiones se normaliza; 13 o 15 dígitos inválido; letras inválidas; vacío inválido.
7. **invoice-rules.test.ts (consumidor final y exonerados)**: consumidor final con total L 9,999.99 sin datos (válido); exactamente L 10,000.00 sin datos (válido, porque la regla aplica cuando **excede**); L 10,000.01 sin nombre o sin identificación (inválido); L 10,000.01 con nombre y tipo/número de identificación (válido); umbral configurable; cliente con RTN sin RTN (inválido); factura con importe exonerado sin OCE, constancia ni registro SAG (inválido) y con al menos uno (válido); emisión con CAI vencido o rango agotado (inválido).
8. **invoice-calculator.test.ts**: solo gravado 15 %; solo gravado 18 %; mezcla 15 % y 18 %; mezcla con exento, exonerado y tasa cero; descuentos por línea y global prorrateado; precios con ISV incluido; redondeos de medio centavo; que la suma de bases + ISV = total; cantidades decimales.
9. **amount-in-words.test.ts**: 0.00 → "CERO LEMPIRAS CON 00/100"; 1.00 → "UN LEMPIRA CON 00/100" (o la forma que definas, documentada); 21.50; 100.00 → "CIEN LEMPIRAS..."; 101.00; 1,000.00; 10,407.50; 21,000.00 (apócope "VEINTIÚN MIL" si aplica); 1,000,000.00 → "UN MILLÓN..."; 2,000,000.00; centavos 0.01 y 0.99; montos grandes.
10. **credit-debit-notes.test.ts**: nota de crédito parcial y total; nota que excede el saldo acreditable (inválido); varias notas sobre la misma factura; nota sobre factura anulada (inválido); nota de débito suma; efecto en el débito fiscal por tasa; referencia obligatoria a CAI, correlativo y fecha de la factura original.
11. **cancellation.test.ts**: anular cambia estado y no libera el correlativo; documento anulado no admite notas; evento registrado.
12. **cash-session.test.ts**: pagos mixtos que suman el total; pago insuficiente (inválido); cambio solo sobre efectivo; arqueo con sobrante y faltante.
13. **receivables.test.ts**: saldo tras abonos; abono mayor al saldo (inválido); estado vencido según fecha inyectada; construcción del enlace de WhatsApp con mensaje codificado.
14. **exports.test.ts**: libro de ventas con columnas esperadas y anuladas marcadas; resumen ISV por tasa; CSV de apoyo DMC con encabezados 200-RTN, 7-CAI, 8-N.º de documento, 900-Fecha de emisión, 100-Fecha contable, etc., RTN sin guiones, fechas DD/MM/AAAA, número con plecas, escape correcto de comas y comillas.
15. **audit.test.ts**: cadena válida; detección de alteración de una entrada intermedia; detección de entrada eliminada.
16. **fiscal-emitter.test.ts**: CaiLocalAdapter emite y asigna correlativos consecutivos; bloquea con CAI vencido; SarElectronicInvoiceAdapter devuelve el error "pendiente" sin llamar a ningún servicio externo; el mapper produce el borrador marcado NO_OFICIAL.
17. **dates.test.ts**: vencimiento del ISV (día 10 del mes siguiente), de la DMC (día 8 del mes siguiente), cambio de año (diciembre → enero), zona horaria America/Tegucigalpa.

Meta de cobertura: **≥ 90 %** en src/domain/**.

---

## 8. Calidad de código y criterios de aceptación

- TypeScript strict, **sin any** (usa unknown y narrowing).
- **Nada de punto flotante** para dinero ni impuestos; todo en centavos enteros.
- Dominio puro y determinista; fechas inyectadas mediante un puerto Clock.
- Errores de negocio tipados con mensajes claros en español; estados de carga, vacío y error en la UI.
- UI accesible: etiquetas en formularios, navegación por teclado, contraste suficiente, foco visible, componentes shadcn/ui.
- Sin secretos en el código; sin llamadas a servicios externos del SAR.
- **README.md** en español con: descripción, requisitos, instalación, cómo levantar la demo, cómo correr pruebas, arquitectura, reglas del SAR implementadas con su fuente, limitaciones y pendientes del Acuerdo 739-2026, y un guion de demo de 5 minutos.
- Criterios de aceptación:
  1. pnpm install && pnpm db:reset && pnpm dev levanta la demo con datos semilla.
  2. Se puede hacer una venta en el POS, emitir la factura, verla e imprimirla con todos los requisitos.
  3. El sistema bloquea emitir con CAI vencido o rango agotado, y exige datos del cliente cuando una venta a consumidor final excede L 10,000.00.
  4. No existe forma de emitir recibos por honorarios ni constancias de donación.
  5. Notas de crédito y débito, anulación, cierre de caja, cuentas por cobrar y exportaciones funcionan.
  6. pnpm lint, pnpm typecheck, pnpm test y pnpm build terminan sin errores.

---

## 9. Lo que NO debes hacer

- No inventes endpoints, JSON Schema, algoritmos de CAEE ni formatos de firma del SAR.
- No implementes la emisión de Recibos por Honorarios Profesionales ni Constancias de Donación.
- No borres ni edites documentos fiscales emitidos.
- No uses number flotante para cálculos monetarios.
- No pongas lógica fiscal dentro de componentes de React.

---

## 10. Fuentes normativas usadas (para el README)

- Acuerdo 481-2017, Reglamento del Régimen de Facturación, Otros Documentos Fiscales y Registro Fiscal de Imprentas (La Gaceta, 10 de agosto de 2017): https://www.tsc.gob.hn/web/leyes/Acuerdo_No_481_2017.pdf
- Acuerdo 739-2026, reforma al Reglamento del Régimen de Facturación (La Gaceta No. 37,314, 7 de diciembre de 2026): https://www.sar.gob.hn/download/acuerdo-no-739-2026/
- SAR, Guía rápida del Recibo por Honorarios Profesionales desde la Oficina Virtual: https://www.sar.gob.hn/wp-content/uploads/2026/12/guia-rapida-recibo-honorarios.pdf
- SAR, Ayuda Declaración Mensual de Compras (DMC-527), agosto 2026: https://www.sar.gob.hn/download/ayuda-declaracion-mensual-de-compras-dmc/
- SAR, Generalidades Declaración Impuesto Sobre Ventas, junio 2026: https://www.sar.gob.hn/download/generalidades-impuesto-sobre-ventas/
- SAR, Facturación: https://www.sar.gob.hn/facturacion/

---

## 11. Entregables

- Código completo del MVP con la estructura de la sección 4.
- Migraciones y seed de Prisma.
- Suites de pruebas de la sección 7, todas en verde.
- README.md según la sección 8.

## 12. Orden de trabajo sugerido

1. Inicializa Next.js + TypeScript strict + Tailwind + shadcn/ui + Vitest + Prisma/SQLite.
2. Implementa el dominio src/domain/sar/* con sus pruebas (TDD).
3. Implementa puertos, casos de uso, adaptadores fiscales y bitácora, con pruebas.
4. Crea el esquema de Prisma y el seed.
5. Construye la UI: layout, dashboard, POS, facturas, notas, CAI, caja, cuentas por cobrar, compras, reportes, auditoría, preparación 739-2026.
6. Escribe el README.
7. Ejecuta lint, typecheck, pruebas con cobertura y build; corrige hasta que todo pase y resume lo hecho.
