import { describe, expect, it } from "vitest";
import {
  getTourForPathname,
  GUIDED_TOURS,
  resolveTourKeyForPathname,
} from "@/lib/guided-tours";

describe("guided-tours (recorrido guiado por página)", () => {
  it("resuelve correctamente cada ruta del proyecto a su guía correspondiente", () => {
    expect(resolveTourKeyForPathname("/")).toBe("dashboard");
    expect(resolveTourKeyForPathname("/pos")).toBe("pos");
    expect(resolveTourKeyForPathname("/facturas")).toBe("facturas");
    expect(resolveTourKeyForPathname("/facturas/cm5abc123")).toBe("factura-detalle");
    expect(resolveTourKeyForPathname("/caja")).toBe("caja");
    expect(resolveTourKeyForPathname("/cuentas-por-cobrar")).toBe("cuentas-por-cobrar");
    expect(resolveTourKeyForPathname("/cuentas-por-pagar")).toBe("cuentas-por-pagar");
    expect(resolveTourKeyForPathname("/inventario")).toBe("inventario");
    expect(resolveTourKeyForPathname("/compras")).toBe("compras");
    expect(resolveTourKeyForPathname("/cai")).toBe("cai");
    expect(resolveTourKeyForPathname("/reportes")).toBe("reportes");
    expect(resolveTourKeyForPathname("/auditoria")).toBe("auditoria");
    expect(resolveTourKeyForPathname("/acuerdo-739-2026")).toBe("acuerdo-739");
    expect(resolveTourKeyForPathname("/bancos")).toBe("bancos");
    expect(resolveTourKeyForPathname("/partidas")).toBe("partidas");
    expect(resolveTourKeyForPathname("/libros-contables")).toBe("libros-contables");
    expect(resolveTourKeyForPathname("/activos-fijos")).toBe("activos-fijos");
    expect(resolveTourKeyForPathname("/estados-financieros")).toBe("estados-financieros");
    expect(resolveTourKeyForPathname("/transporte")).toBe("transporte");
    expect(resolveTourKeyForPathname("/configuracion")).toBe("configuracion");
    expect(resolveTourKeyForPathname("/ruta-desconocida")).toBeNull();
  });

  it("todas las guías definidas tienen pasos válidos con título y descripción", () => {
    const keys = Object.keys(GUIDED_TOURS);
    expect(keys.length).toBe(20);

    for (const key of keys) {
      const tour = GUIDED_TOURS[key]!;
      expect(tour.steps.length).toBeGreaterThanOrEqual(2);
      for (const step of tour.steps) {
        expect(step.title.trim().length).toBeGreaterThan(2);
        expect(step.description.trim().length).toBeGreaterThan(10);
      }
    }

    expect(getTourForPathname("/pos/")?.key).toBe("pos");
    expect(getTourForPathname("/no-existe")).toBeNull();
  });
});
