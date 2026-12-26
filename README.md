# Aria — Facturación y Punto de Venta (POS) SAR Honduras

**Aria** es un MVP demo funcional de **Facturación y Punto de Venta (POS)** diseñado para MIPYMES de Honduras. Cumple el **Régimen de Facturación vigente (Acuerdo 481-2017 y sus reformas)** y está arquitectónicamente preparado para la incorporación gradual de la **factura electrónica del Acuerdo 739-2026** sin inventar especificaciones técnicas que el SAR aún no ha publicado.

> **Aviso importante:** Este proyecto utiliza datos ficticios de demostración (*Distribuidora La Ceiba, S. de R.L.*) y no se conecta ni transmite documentos a servicios del SAR.

---

## Requisitos

- **Node.js** 20 o superior (probado en Node 24)
- **pnpm** 10+ (también se incluyen equivalentes con `npm`)
- Sin dependencias externas ni base de datos remota: usa **SQLite local** (`prisma/dev.db`) con Prisma.

---

## Instalación y puesta en marcha rápida

### Con `pnpm` (recomendado)

```bash
pnpm install
pnpm db:reset
pnpm dev
```

### Con `npm`

```bash
npm install
npm run db:reset
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000) en tu navegador. La base de datos se crea y se siembra automáticamente con datos realistas de Honduras listos para demostrar.

---

## Scripts disponibles

| Script | Descripción |
|---|---|
| `pnpm dev` | Inicia el servidor de desarrollo Next.js |
| `pnpm build` | Genera el cliente Prisma y compila el build de producción |
| `pnpm lint` | Ejecuta ESLint (Next.js + reglas estrictas TypeScript, sin `any`) |
| `pnpm typecheck` | Verifica tipos con `tsc --noEmit` (`strict` + `noUncheckedIndexedAccess`) |
| `pnpm test` | Ejecuta todas las suites unitarias con Vitest |
| `pnpm test:coverage` | Ejecuta las pruebas y valida cobertura (meta ≥ 90 % en `src/domain/**`) |
| `pnpm db:seed` | Siembra los datos demo sin reiniciar migraciones |
| `pnpm db:reset` | Regenera cliente Prisma, aplica migraciones desde cero y siembra la demo |

---

## Arquitectura

Aria aplica arquitectura limpia aislando el dominio fiscal de Next.js, React y Prisma:

```text
src/
  domain/
    sar/                  # Dominio fiscal puro y determinista (fechas inyectadas, centavos enteros)
      money.ts            # Aritmética entera en centavos + BigInt half-up, formato Lempiras (L)
      rtn.ts              # Normalización y validación RTN (14 dígitos sin guiones)
      cai.ts              # Validación de CAI (6-6-6-6-6-2, máx. 37 caracteres, configurable)
      cai-authorization.ts# Vigencia, rangos, bloqueos y semáforo Verde/Amarillo/Rojo/Bloqueado
      document-number.ts  # Correlativo 16 dígitos NNN-NNN-NN-NNNNNNNN y formato DMC con plecas
      document-types.ts   # Catálogo 01..10 y bloqueo regulatorio de 04 y 06 (Acuerdo 739-2026)
      tax.ts              # Tratamientos fiscales (15%, 18%, Exento, Exonerado, Tasa Cero)
      invoice-calculator.ts# Cálculo consolidado por tasa, descuentos prorrateados e ISV incluido
      invoice-rules.ts    # Validaciones pre-emisión (regla L 10,000, RTN, exoneración, CAI)
      credit-debit-notes.ts# Reglas de NC (07), ND (08), saldo acreditable y efecto fiscal neto
      cancellation.ts     # Anulación art. 41 conservando correlativo sin reutilizar
      amount-in-words.ts  # Conversión exacta de Lempiras a letras en español
      dates.ts            # Fechas en zona America/Tegucigalpa, vencimientos ISV (10) y DMC (8)
      audit.ts            # Bitácora append-only con hash encadenado SHA-256 y verifyAuditChain()
      exports.ts          # CSV UTF-8 BOM (Libro de ventas, DMC 527-52) y JSON interno no oficial
      labels.ts           # Rótulos fiscales configurables
    sales/                # Pagos mixtos, arqueo por denominaciones, CxC y enlace WhatsApp
    inventory/            # Existencias en milésimas enteras (soporta cantidades decimales)
  application/
    ports/                # Clock, FiscalEmitterAdapter, CaiAllocatorPort
    dto/                  # Esquemas Zod para Server Actions
    use-cases/            # Transacciones atómicas de emisión, notas, caja, compras y reportes
  infrastructure/
    db/                   # PrismaClient SQLite
    fiscal/               # CaiLocalAdapter (activo), SarElectronicInvoiceAdapter (stub), Mapper 739
    audit/                # Persistencia append-only de la bitácora
  app/                    # Rutas App Router, Server Actions y Route Handlers de exportación
  components/             # UI profesional con shadcn/ui y vistas imprimibles Carta / 80 mm
```

### Decisiones técnicas clave

- **Dinero en centavos enteros (sin punto flotante):** Todos los precios, bases, descuentos, impuestos y totales se almacenan como enteros (`Int`) en SQLite y se operan en el dominio con aritmética entera y `BigInt`.
- **Cálculo del ISV por tasa sobre base consolidada:** Conforme a buenas prácticas fiscales, el ISV (15 % y 18 %) se redondea **half-up** sobre el total acumulado de la base de cada tasa (no línea por línea). En productos con precio **ISV incluido**, la base se extrae mediante aritmética entera ajustando el centavo de modo que `base + ISV = total` siempre se cumpla exactamente.
- **Snapshots inmutables:** Cada factura, nota de crédito o nota de débito guarda una copia de los datos del emisor, cliente y CAI vigentes al momento de emitirse. Ningún documento emitido se edita ni se elimina.
- **Correlativo atómico:** La asignación del correlativo se realiza dentro de una transacción Prisma que valida y actualiza `nextCorrelative` de forma atómica.
- **Guías interactivas por pantalla:** En la primera visita a cada página se lanza automáticamente un recorrido guiado tipo spotlight (estilo Driver.js) que explica cada proceso y se guarda en `localStorage`; puede repetirse o reiniciarse desde el botón **Guía** del encabezado.

---

## Reglas del SAR implementadas y fuentes normativas

| Regla implementada | Referencia normativa |
|---|---|
| Numeración correlativa de 16 dígitos (`NNN-NNN-NN-NNNNNNNN`, casa matriz `000`, reinicio tras `99999999`) | Acuerdo 481-2017, arts. 10, 25, 27, 29 y 33 |
| Formato de CAI `XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX` (37 caracteres, configurable), vigencia máxima 1 año y bloqueo por vencimiento o agotamiento | Acuerdo 481-2017, art. 62; Ayuda DMC-527 (ago. 2026) |
| Requisitos de formato y emisión de Factura (datos del emisor, CAI, rango, fecha límite, destino de ejemplares, desglose por tarifa, monto en números y letras) | Acuerdo 481-2017, arts. 10 y 11 |
| Regla de consumidor final: datos obligatorios del cliente cuando la venta **excede** L 10,000.00 (estrictamente `>`; configurable) | Acuerdo 481-2017, art. 11 |
| Respaldo obligatorio en ventas exoneradas: al menos uno de N.º OCE, Constancia de Exonerados o Registro SAG | Acuerdo 481-2017, art. 11.4 |
| Tratamientos fiscales separados: Gravado 15 %, Gravado 18 % (alcohol/cigarrillos), Exento, Exonerado y Tasa Cero (exportaciones, art. 12) | Ley del ISV; Acuerdo 481-2017, art. 12; Generalidades ISV (jun. 2026) |
| RTN de 14 dígitos numéricos sin guiones (validación únicamente de formato; no existe dígito verificador público) | Ayuda DMC-527 (ago. 2026) |
| Notas de Crédito (07) y Notas de Débito (08) vinculadas con CAI propio, referencia a factura origen y control de saldo acreditable | Acuerdo 481-2017, arts. 4, 26 y 28 |
| Anulación con marca de agua `ANULADA`, conservación de correlativo sin reutilizar y aviso de documentos no utilizados (art. 42, 10 días hábiles del mes siguiente) | Acuerdo 481-2017, arts. 41 y 42 |
| Integración con inventario, bitácora de auditoría con hash SHA-256 encadenado y exportaciones CSV/JSON | Acuerdo 481-2017, art. 53; Acuerdo 739-2026, art. 54-A |
| **Prohibición de emitir** Recibo por Honorarios (04) y Constancia de Donación (06): exclusivos de la Oficina Virtual del SAR | Acuerdo 739-2026, arts. 47 y 53-A |
| Archivo de apoyo DMC (hoja `527-52`) con columnas oficiales configurables, fechas `DD/MM/AAAA`, RTN sin guiones y números con plecas (`001/007/01/00000001`) | Ayuda DMC-527 (ago. 2026) |
| Vencimientos fiscales: declaración ISV primeros 10 días calendario; DMC primeros 8 días calendario del mes siguiente | Generalidades ISV y Ayuda DMC-527 |

### Fuentes oficiales consultadas

- Acuerdo 481-2017 (La Gaceta, 10 de agosto de 2017): https://www.tsc.gob.hn/web/leyes/Acuerdo_No_481_2017.pdf
- Acuerdo 739-2026 (La Gaceta No. 37,314, 7 de diciembre de 2026): https://www.sar.gob.hn/download/acuerdo-no-739-2026/
- SAR, Guía rápida Recibo por Honorarios Profesionales (Oficina Virtual): https://www.sar.gob.hn/wp-content/uploads/2026/12/guia-rapida-recibo-honorarios.pdf
- SAR, Ayuda Declaración Mensual de Compras (DMC-527, agosto 2026): https://www.sar.gob.hn/download/ayuda-declaracion-mensual-de-compras-dmc/
- SAR, Generalidades Declaración Impuesto Sobre Ventas (junio 2026): https://www.sar.gob.hn/download/generalidades-impuesto-sobre-ventas/
- SAR, Portal de Facturación: https://www.sar.gob.hn/facturacion/

---

## Limitaciones del MVP y pendientes del Acuerdo 739-2026

1. **Emisión electrónica en modo stub (`SarElectronicInvoiceAdapter`):** El SAR todavía no ha publicado el acuerdo de obligatoriedad/calendario, el JSON Schema oficial, los catálogos fiscales, el algoritmo del CAEE, los endpoints de la API ni el plazo exacto de transmisión dentro del máximo de 24 horas. Por ello, Aria opera por defecto con `CaiLocalAdapter` (`FISCAL_MODE=CAI_LOCAL`) y el adaptador electrónico retorna un error controlado sin conectarse a servicios externos.
2. **Borrador JSON interno (`NO_OFICIAL`):** La exportación JSON y el visor de la pantalla *Preparación 739-2026* están explícitamente marcados como `NO_OFICIAL` y sirven únicamente como estructura interna de respaldo (art. 54-A) hasta que se publiquen los protocolos del art. 58.
3. **DMC y avisos art. 42:** Aria no presenta declaraciones ni comunicaciones ante el SAR; genera archivos CSV de apoyo y muestra avisos informativos.
4. **Productos exentos:** Los productos marcados como exentos en los datos semilla están identificados como configurables, ya que la exención depende de la normativa vigente de la canasta básica.
5. **Usuarios demo:** El selector de usuario en el encabezado (Cajero, Supervisor, Administrador) es solo demostrativo y no sustituye un sistema de autenticación en producción.

---

## Guion de demo comercial (5 minutos)

1. **Minuto 0:00 – 1:00 · Panel Principal (`/`):** Muestra las ventas del día y del mes, el débito fiscal ISV, el **semáforo CAI** en vivo (Factura en Verde, Nota de Débito en Amarillo, Nota de Crédito en Rojo), el aviso art. 42 del CAI histórico vencido, alertas de cuentas por cobrar vencidas y vencimientos de ISV (día 10) y DMC (día 8).
2. **Minuto 1:00 – 2:30 · Punto de Venta (`/pos`):**
   - Agrega productos gravados 15 %, bebidas alcohólicas 18 % y canasta básica exenta para ver el desglose ISV en tiempo real.
   - Agrega la **Planta Eléctrica 3500W** (supera L 10,000.00) con *Consumidor Final* para demostrar cómo Aria activa automáticamente la validación legal de nombre y DNI (art. 11).
   - Realiza un **pago mixto** (tarjeta + efectivo con cálculo de cambio) y emite la factura.
   - Abre la factura recién emitida en **Vista Carta** y **Ticket 80 mm**, mostrando CAI, rango, fecha límite, desglose, total en letras y destino de ejemplares.
3. **Minuto 2:30 – 3:30 · Notas, Anulación y Bloqueo CAI (`/facturas`, `/cai`):**
   - Desde una factura emitida, genera una **Nota de Crédito (07)** con devolución al inventario y muestra cómo resta del débito fiscal y controla el saldo acreditable.
   - En **Semáforo CAI (`/cai`)**, activa temporalmente el CAI vencido de Factura (01) y regresa al POS para evidenciar el **bloqueo automático**; luego reactiva el CAI vigente.
4. **Minuto 3:30 – 4:15 · Caja y Cuentas por Cobrar (`/caja`, `/cuentas-por-cobrar`):**
   - Muestra el arqueo de caja por denominaciones de Lempiras (`L 500` a `5¢`) con detección de sobrante/faltante.
   - En Cuentas por Cobrar, haz clic en **"Recordar por WhatsApp"** en la cuenta vencida para mostrar el enlace `wa.me` prellenado.
5. **Minuto 4:15 – 5:00 · Reportes, Auditoría y 739-2026 (`/reportes`, `/auditoria`, `/acuerdo-739-2026`):**
   - Exporta el **Libro de Ventas (CSV)** y el **Apoyo DMC 527-52 (CSV)** (verificando RTN de 14 dígitos sin guiones y correlativos con plecas).
   - En **Bitácora de Auditoría**, pulsa **"Verificar integridad"** para validar la cadena SHA-256 completa.
   - Cierra en **Preparación 739-2026**, probando el stub controlado y revisando el borrador JSON marcado `NO_OFICIAL`.
