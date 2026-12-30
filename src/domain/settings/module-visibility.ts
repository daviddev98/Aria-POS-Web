export type AppGroupId =
  | "operacion"
  | "comercial"
  | "transporte"
  | "contabilidad"
  | "cumplimiento"
  | "sistema";

export type AppModuleId =
  | "dashboard"
  | "pos"
  | "facturas"
  | "caja"
  | "cuentas-por-cobrar"
  | "cuentas-por-pagar"
  | "inventario"
  | "compras"
  | "transporte"
  | "bancos"
  | "partidas"
  | "libros-contables"
  | "activos-fijos"
  | "estados-financieros"
  | "cai"
  | "reportes"
  | "auditoria"
  | "acuerdo-739-2026"
  | "configuracion";

export type DashboardSectionId =
  | "dashboard.kpis"
  | "dashboard.cai"
  | "dashboard.alerts"
  | "dashboard.recent";

export type ModulePresetId = "FULL_ERP" | "POS_ONLY" | "COMMERCIAL_POS" | "ACCOUNTING_SAR";

export type UserRole = "ADMINISTRADOR" | "SUPERVISOR" | "CAJERO";
export type AuthProviderType = "LOCAL" | "GOOGLE" | "MICROSOFT" | "OIDC";

export interface PartialSectionDefinition {
  id: DashboardSectionId;
  label: string;
}

export interface AppModuleDefinition {
  id: AppModuleId;
  groupId: AppGroupId;
  href: string;
  label: string;
  locked?: boolean;
  sections?: readonly PartialSectionDefinition[];
}

export interface AppGroupDefinition {
  id: AppGroupId;
  label: string;
  locked?: boolean;
  modules: readonly AppModuleDefinition[];
}

export const DASHBOARD_SECTIONS: readonly PartialSectionDefinition[] = [
  { id: "dashboard.kpis", label: "Indicadores KPI (hoy, mes, ISV y caja)" },
  { id: "dashboard.cai", label: "Semáforo CAI en portada" },
  { id: "dashboard.alerts", label: "Alertas SAR, mora y stock bajo" },
  { id: "dashboard.recent", label: "Tabla de últimas facturas" },
];

export const APP_MODULE_GROUPS: readonly AppGroupDefinition[] = [
  {
    id: "operacion",
    label: "Operación diaria",
    modules: [
      {
        id: "dashboard",
        groupId: "operacion",
        href: "/",
        label: "Panel principal",
        sections: DASHBOARD_SECTIONS,
      },
      { id: "pos", groupId: "operacion", href: "/pos", label: "Punto de Venta (POS)" },
      { id: "facturas", groupId: "operacion", href: "/facturas", label: "Facturas y Notas" },
      { id: "caja", groupId: "operacion", href: "/caja", label: "Caja y Turnos" },
    ],
  },
  {
    id: "comercial",
    label: "Gestión comercial",
    modules: [
      {
        id: "cuentas-por-cobrar",
        groupId: "comercial",
        href: "/cuentas-por-cobrar",
        label: "Cuentas por Cobrar",
      },
      {
        id: "cuentas-por-pagar",
        groupId: "comercial",
        href: "/cuentas-por-pagar",
        label: "Cuentas por Pagar",
      },
      { id: "inventario", groupId: "comercial", href: "/inventario", label: "Inventario" },
      { id: "compras", groupId: "comercial", href: "/compras", label: "Compras y DMC" },
    ],
  },
  {
    id: "transporte",
    label: "Transporte Terrestre",
    modules: [
      {
        id: "transporte",
        groupId: "transporte",
        href: "/transporte",
        label: "Flota y Mantenimientos",
      },
    ],
  },
  {
    id: "contabilidad",
    label: "Contabilidad",
    modules: [
      { id: "bancos", groupId: "contabilidad", href: "/bancos", label: "Bancos" },
      { id: "partidas", groupId: "contabilidad", href: "/partidas", label: "Partidas Contables" },
      {
        id: "libros-contables",
        groupId: "contabilidad",
        href: "/libros-contables",
        label: "Libro Diario y Mayor",
      },
      { id: "activos-fijos", groupId: "contabilidad", href: "/activos-fijos", label: "Activo Fijo" },
      {
        id: "estados-financieros",
        groupId: "contabilidad",
        href: "/estados-financieros",
        label: "Estados Financieros",
      },
    ],
  },
  {
    id: "cumplimiento",
    label: "Cumplimiento SAR",
    modules: [
      { id: "cai", groupId: "cumplimiento", href: "/cai", label: "Semáforo CAI" },
      { id: "reportes", groupId: "cumplimiento", href: "/reportes", label: "Reportes e ISV" },
      { id: "auditoria", groupId: "cumplimiento", href: "/auditoria", label: "Bitácora de Auditoría" },
      {
        id: "acuerdo-739-2026",
        groupId: "cumplimiento",
        href: "/acuerdo-739-2026",
        label: "Preparación 739-2026",
      },
    ],
  },
  {
    id: "sistema",
    label: "Sistema",
    locked: true,
    modules: [
      {
        id: "configuracion",
        groupId: "sistema",
        href: "/configuracion",
        label: "Configuración",
        locked: true,
      },
    ],
  },
];

export const ALL_APP_MODULES: readonly AppModuleDefinition[] = APP_MODULE_GROUPS.flatMap(
  (g) => g.modules,
);

const VALID_GROUP_IDS = new Set<string>(APP_MODULE_GROUPS.map((g) => g.id));
const VALID_MODULE_IDS = new Set<string>(ALL_APP_MODULES.map((m) => m.id));
const VALID_SECTION_IDS = new Set<string>(DASHBOARD_SECTIONS.map((s) => s.id));

const MODULE_BY_ID: Readonly<Record<AppModuleId, AppModuleDefinition>> = Object.fromEntries(
  ALL_APP_MODULES.map((m) => [m.id, m]),
) as Readonly<Record<AppModuleId, AppModuleDefinition>>;

export interface ModuleVisibilityConfig {
  hiddenGroups: AppGroupId[];
  hiddenModules: AppModuleId[];
  hiddenSections: DashboardSectionId[];
}

export function createDefaultModuleVisibilityConfig(): ModuleVisibilityConfig {
  return {
    hiddenGroups: [],
    hiddenModules: [],
    hiddenSections: [],
  };
}

export function normalizeModuleVisibilityConfig(
  raw: Partial<ModuleVisibilityConfig> | null | undefined,
): ModuleVisibilityConfig {
  if (!raw) return createDefaultModuleVisibilityConfig();

  const hiddenGroups = Array.from(
    new Set(
      (Array.isArray(raw.hiddenGroups) ? raw.hiddenGroups : []).filter(
        (id): id is AppGroupId =>
          typeof id === "string" && VALID_GROUP_IDS.has(id) && id !== "sistema",
      ),
    ),
  ).sort();

  const hiddenModules = Array.from(
    new Set(
      (Array.isArray(raw.hiddenModules) ? raw.hiddenModules : []).filter(
        (id): id is AppModuleId =>
          typeof id === "string" && VALID_MODULE_IDS.has(id) && id !== "configuracion",
      ),
    ),
  ).sort();

  const hiddenSections = Array.from(
    new Set(
      (Array.isArray(raw.hiddenSections) ? raw.hiddenSections : []).filter(
        (id): id is DashboardSectionId => typeof id === "string" && VALID_SECTION_IDS.has(id),
      ),
    ),
  ).sort();

  return { hiddenGroups, hiddenModules, hiddenSections };
}

export function parseModuleVisibilityConfig(rawJson?: string | null): ModuleVisibilityConfig {
  if (!rawJson || rawJson.trim().length === 0) {
    return createDefaultModuleVisibilityConfig();
  }
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (typeof parsed !== "object" || parsed === null) {
      return createDefaultModuleVisibilityConfig();
    }
    return normalizeModuleVisibilityConfig(parsed as Partial<ModuleVisibilityConfig>);
  } catch {
    return createDefaultModuleVisibilityConfig();
  }
}

export function serializeModuleVisibilityConfig(config: ModuleVisibilityConfig): string {
  return JSON.stringify(normalizeModuleVisibilityConfig(config));
}

export function isGroupVisible(config: ModuleVisibilityConfig, groupId: AppGroupId): boolean {
  if (groupId === "sistema") return true;
  if (config.hiddenGroups.includes(groupId)) return false;
  const group = APP_MODULE_GROUPS.find((g) => g.id === groupId);
  if (!group) return false;
  return group.modules.some((m) => !config.hiddenModules.includes(m.id));
}

export function isModuleVisible(config: ModuleVisibilityConfig, moduleId: AppModuleId): boolean {
  if (moduleId === "configuracion") return true;
  const def = MODULE_BY_ID[moduleId];
  if (!def) return false;
  if (config.hiddenGroups.includes(def.groupId)) return false;
  return !config.hiddenModules.includes(moduleId);
}

export function isSectionVisible(
  config: ModuleVisibilityConfig,
  sectionId: DashboardSectionId,
): boolean {
  if (!isModuleVisible(config, "dashboard")) return false;
  return !config.hiddenSections.includes(sectionId);
}

export function resolveModuleIdForPathname(pathname: string): AppModuleId | null {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/") return "dashboard";
  if (normalized.startsWith("/facturas/")) return "facturas";
  const match = ALL_APP_MODULES.find((m) => m.href !== "/" && normalized === m.href);
  return match?.id ?? null;
}

export function isPathnameHidden(config: ModuleVisibilityConfig, pathname: string): boolean {
  const moduleId = resolveModuleIdForPathname(pathname);
  if (!moduleId || moduleId === "configuracion") return false;
  return !isModuleVisible(config, moduleId);
}

export function toggleGroupVisibility(
  config: ModuleVisibilityConfig,
  groupId: AppGroupId,
  visible: boolean,
): ModuleVisibilityConfig {
  if (groupId === "sistema") return normalizeModuleVisibilityConfig(config);
  const group = APP_MODULE_GROUPS.find((g) => g.id === groupId);
  if (!group) return normalizeModuleVisibilityConfig(config);

  const groupModuleIds = new Set<AppModuleId>(group.modules.map((m) => m.id));
  if (!visible) {
    return normalizeModuleVisibilityConfig({
      ...config,
      hiddenGroups: [...config.hiddenGroups, groupId],
    });
  }

  return normalizeModuleVisibilityConfig({
    ...config,
    hiddenGroups: config.hiddenGroups.filter((g) => g !== groupId),
    hiddenModules: config.hiddenModules.filter((m) => !groupModuleIds.has(m)),
  });
}

export function toggleModuleVisibility(
  config: ModuleVisibilityConfig,
  moduleId: AppModuleId,
  visible: boolean,
): ModuleVisibilityConfig {
  if (moduleId === "configuracion") return normalizeModuleVisibilityConfig(config);
  const def = MODULE_BY_ID[moduleId];
  if (!def) return normalizeModuleVisibilityConfig(config);

  const group = APP_MODULE_GROUPS.find((g) => g.id === def.groupId);
  const groupModuleIds = group ? group.modules.map((m) => m.id) : [];

  if (!visible) {
    const nextHiddenModules = Array.from(new Set([...config.hiddenModules, moduleId]));
    const allGroupHidden =
      groupModuleIds.length > 0 && groupModuleIds.every((id) => nextHiddenModules.includes(id));
    return normalizeModuleVisibilityConfig({
      ...config,
      hiddenGroups: allGroupHidden
        ? [...config.hiddenGroups, def.groupId]
        : config.hiddenGroups,
      hiddenModules: nextHiddenModules,
    });
  }

  // Si el grupo padre estaba oculto completo, se desbloquea el grupo manteniendo ocultos los hermanos
  const wasGroupHidden = config.hiddenGroups.includes(def.groupId);
  const siblingIds = wasGroupHidden ? groupModuleIds.filter((id) => id !== moduleId) : [];

  return normalizeModuleVisibilityConfig({
    ...config,
    hiddenGroups: config.hiddenGroups.filter((g) => g !== def.groupId),
    hiddenModules: [
      ...config.hiddenModules.filter((m) => m !== moduleId),
      ...siblingIds,
    ],
  });
}

export function toggleSectionVisibility(
  config: ModuleVisibilityConfig,
  sectionId: DashboardSectionId,
  visible: boolean,
): ModuleVisibilityConfig {
  if (!visible) {
    return normalizeModuleVisibilityConfig({
      ...config,
      hiddenSections: [...config.hiddenSections, sectionId],
    });
  }
  return normalizeModuleVisibilityConfig({
    ...config,
    hiddenSections: config.hiddenSections.filter((s) => s !== sectionId),
  });
}

export function applyModulePreset(presetId: ModulePresetId): ModuleVisibilityConfig {
  switch (presetId) {
    case "FULL_ERP":
      return createDefaultModuleVisibilityConfig();
    case "POS_ONLY":
      return normalizeModuleVisibilityConfig({
        hiddenGroups: ["transporte", "contabilidad"],
        hiddenModules: [
          "cuentas-por-cobrar",
          "cuentas-por-pagar",
          "compras",
          "auditoria",
          "acuerdo-739-2026",
        ],
        hiddenSections: [],
      });
    case "COMMERCIAL_POS":
      return normalizeModuleVisibilityConfig({
        hiddenGroups: ["contabilidad"],
        hiddenModules: ["acuerdo-739-2026"],
        hiddenSections: [],
      });
    case "ACCOUNTING_SAR":
      return normalizeModuleVisibilityConfig({
        hiddenGroups: [],
        hiddenModules: ["pos", "caja"],
        hiddenSections: [],
      });
  }
}

export interface VisibilitySummary {
  visibleGroups: number;
  totalGroups: number;
  visibleModules: number;
  totalModules: number;
  visibleSections: number;
  totalSections: number;
}

export function getVisibilitySummary(config: ModuleVisibilityConfig): VisibilitySummary {
  const visibleGroups = APP_MODULE_GROUPS.filter((g) => isGroupVisible(config, g.id)).length;
  const visibleModules = ALL_APP_MODULES.filter((m) => isModuleVisible(config, m.id)).length;
  const visibleSections = DASHBOARD_SECTIONS.filter((s) => isSectionVisible(config, s.id)).length;

  return {
    visibleGroups,
    totalGroups: APP_MODULE_GROUPS.length,
    visibleModules,
    totalModules: ALL_APP_MODULES.length,
    visibleSections,
    totalSections: DASHBOARD_SECTIONS.length,
  };
}

export const MODULE_PRESET_LABELS: Readonly<
  Record<ModulePresetId, { label: string; summary: string }>
> = {
  FULL_ERP: {
    label: "Completo (ERP + SAR)",
    summary: "Todos los módulos operativos, comerciales, contables y fiscales activos.",
  },
  POS_ONLY: {
    label: "Solo POS y Facturación",
    summary: "Caja, POS, Facturas, Inventario, Semáforo CAI y Reportes ISV.",
  },
  COMMERCIAL_POS: {
    label: "Comercial + POS",
    summary: "Operación diaria, Gestión comercial y Cumplimiento SAR sin Contabilidad.",
  },
  ACCOUNTING_SAR: {
    label: "Contable y Fiscal",
    summary: "Enfocado en CxC/CxP, Bancos, Activo Fijo, Balances y SAR (sin caja POS).",
  },
};

export const USER_ROLE_META: Readonly<
  Record<UserRole, { label: string; permissions: readonly string[] }>
> = {
  ADMINISTRADOR: {
    label: "Administrador",
    permissions: [
      "Acceso total a parámetros generales, mapa de módulos y usuarios",
      "Gestión de CAI, configuración fiscal SAR y estados financieros",
      "Anulación de documentos, bajas de activo fijo y conciliación bancaria",
    ],
  },
  SUPERVISOR: {
    label: "Supervisor",
    permissions: [
      "Cierres de caja, notas de crédito/débito y anulaciones operativas",
      "Gestión de inventario, compras DMC, CxC, CxP y bancos",
      "Consulta de reportes fiscales, auditoría y balances",
    ],
  },
  CAJERO: {
    label: "Cajero",
    permissions: [
      "Emisión de facturas en POS, apertura/cierre de turno de caja",
      "Consulta de facturas emitidas, clientes y abonos de CxC",
      "Consulta de stock disponible en catálogo",
    ],
  },
};

export const AUTH_PROVIDER_LABELS: Readonly<Record<AuthProviderType, string>> = {
  LOCAL: "Credenciales locales (futuro)",
  GOOGLE: "Google Workspace / OAuth",
  MICROSOFT: "Microsoft Entra ID",
  OIDC: "SSO Corporativo (OIDC)",
};
