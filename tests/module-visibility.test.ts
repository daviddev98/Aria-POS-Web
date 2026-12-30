import { describe, expect, it } from "vitest";
import {
  applyModulePreset,
  createDefaultModuleVisibilityConfig,
  getVisibilitySummary,
  isGroupVisible,
  isModuleVisible,
  isPathnameHidden,
  isSectionVisible,
  parseModuleVisibilityConfig,
  serializeModuleVisibilityConfig,
  toggleGroupVisibility,
  toggleModuleVisibility,
  toggleSectionVisibility,
} from "@/domain/settings/module-visibility";

describe("module-visibility (mapa de módulos y paneles completos o parciales)", () => {
  it("mantiene visibles todos los grupos, módulos y subpaneles por defecto y protege Configuración", () => {
    const def = createDefaultModuleVisibilityConfig();
    const summary = getVisibilitySummary(def);

    expect(summary.visibleGroups).toBe(summary.totalGroups);
    expect(summary.visibleModules).toBe(summary.totalModules);
    expect(summary.visibleSections).toBe(summary.totalSections);
    expect(isPathnameHidden(def, "/bancos")).toBe(false);

    // Aunque un JSON intente ocultar 'sistema' o 'configuracion', siempre quedan bloqueados como visibles
    const tampered = parseModuleVisibilityConfig(
      JSON.stringify({
        hiddenGroups: ["sistema", "contabilidad"],
        hiddenModules: ["configuracion", "pos"],
        hiddenSections: ["dashboard.recent"],
      }),
    );
    expect(isGroupVisible(tampered, "sistema")).toBe(true);
    expect(isModuleVisible(tampered, "configuracion")).toBe(true);
    expect(isPathnameHidden(tampered, "/configuracion")).toBe(false);
    expect(isGroupVisible(tampered, "contabilidad")).toBe(false);
    expect(isModuleVisible(tampered, "bancos")).toBe(false);
    expect(isPathnameHidden(tampered, "/bancos")).toBe(true);
    expect(isModuleVisible(tampered, "pos")).toBe(false);
    expect(isSectionVisible(tampered, "dashboard.recent")).toBe(false);
    expect(isSectionVisible(tampered, "dashboard.kpis")).toBe(true);
  });

  it("permite ocultar y mostrar grupos completos, módulos individuales y subpaneles parciales", () => {
    let cfg = createDefaultModuleVisibilityConfig();

    // Ocultar bloque completo de Contabilidad
    cfg = toggleGroupVisibility(cfg, "contabilidad", false);
    expect(isGroupVisible(cfg, "contabilidad")).toBe(false);
    expect(isModuleVisible(cfg, "bancos")).toBe(false);
    expect(isModuleVisible(cfg, "activos-fijos")).toBe(false);
    expect(isModuleVisible(cfg, "estados-financieros")).toBe(false);

    // Reactivar solo Bancos dentro de Contabilidad (desbloquea el grupo manteniendo ocultos los hermanos)
    cfg = toggleModuleVisibility(cfg, "bancos", true);
    expect(isGroupVisible(cfg, "contabilidad")).toBe(true);
    expect(isModuleVisible(cfg, "bancos")).toBe(true);
    expect(isModuleVisible(cfg, "activos-fijos")).toBe(false);
    expect(isModuleVisible(cfg, "estados-financieros")).toBe(false);

    // Ocultar el último módulo visible de Contabilidad oculta automáticamente el grupo
    cfg = toggleModuleVisibility(cfg, "bancos", false);
    expect(isGroupVisible(cfg, "contabilidad")).toBe(false);

    // Reactivar el grupo completo restaura todos sus módulos
    cfg = toggleGroupVisibility(cfg, "contabilidad", true);
    expect(isModuleVisible(cfg, "bancos")).toBe(true);
    expect(isModuleVisible(cfg, "activos-fijos")).toBe(true);
    expect(isModuleVisible(cfg, "estados-financieros")).toBe(true);

    // Subpaneles parciales del Panel principal
    cfg = toggleSectionVisibility(cfg, "dashboard.alerts", false);
    expect(isSectionVisible(cfg, "dashboard.alerts")).toBe(false);
    cfg = toggleSectionVisibility(cfg, "dashboard.alerts", true);
    expect(isSectionVisible(cfg, "dashboard.alerts")).toBe(true);

    // Serialización y JSON inválido seguro
    const roundTrip = parseModuleVisibilityConfig(serializeModuleVisibilityConfig(cfg));
    expect(roundTrip).toEqual(cfg);
    expect(parseModuleVisibilityConfig("{invalid json")).toEqual(
      createDefaultModuleVisibilityConfig(),
    );
  });

  it("aplica presets de configuración de módulos correctamente", () => {
    const posOnly = applyModulePreset("POS_ONLY");
    expect(isModuleVisible(posOnly, "pos")).toBe(true);
    expect(isModuleVisible(posOnly, "inventario")).toBe(true);
    expect(isModuleVisible(posOnly, "bancos")).toBe(false);
    expect(isModuleVisible(posOnly, "configuracion")).toBe(true);

    const accSar = applyModulePreset("ACCOUNTING_SAR");
    expect(isModuleVisible(accSar, "pos")).toBe(false);
    expect(isModuleVisible(accSar, "estados-financieros")).toBe(true);
    expect(isModuleVisible(accSar, "bancos")).toBe(true);

    const full = applyModulePreset("FULL_ERP");
    expect(getVisibilitySummary(full).visibleModules).toBe(getVisibilitySummary(full).totalModules);
  });
});
