import { describe, expect, it } from "vitest";
import { amountInWordsLempiras } from "@/domain/sar/amount-in-words";
import { DomainError } from "@/domain/sar/errors";

describe("amount-in-words (monto en letras en Lempiras)", () => {
  it("convierte montos clave con ortografía y apócope correctos en español", () => {
    expect(amountInWordsLempiras(0)).toBe("CERO LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(1)).toBe("CERO LEMPIRAS CON 01/100");
    expect(amountInWordsLempiras(99)).toBe("CERO LEMPIRAS CON 99/100");
    expect(amountInWordsLempiras(100)).toBe("UN LEMPIRA CON 00/100");
    expect(amountInWordsLempiras(2_150)).toBe("VEINTIÚN LEMPIRAS CON 50/100");
    expect(amountInWordsLempiras(10_000)).toBe("CIEN LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(10_100)).toBe("CIENTO UN LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(100_000)).toBe("MIL LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(1_040_750)).toBe(
      "DIEZ MIL CUATROCIENTOS SIETE LEMPIRAS CON 50/100",
    );
    expect(amountInWordsLempiras(2_100_000)).toBe("VEINTIÚN MIL LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(100_000_000)).toBe("UN MILLÓN DE LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(200_000_000)).toBe("DOS MILLONES DE LEMPIRAS CON 00/100");
    expect(amountInWordsLempiras(123_456_789)).toBe(
      "UN MILLÓN DOSCIENTOS TREINTA Y CUATRO MIL QUINIENTOS SESENTA Y SIETE LEMPIRAS CON 89/100",
    );
  });

  it("maneja montos grandes en miles de millones y rechaza negativos", () => {
    expect(amountInWordsLempiras(100_000_000_000)).toBe(
      "MIL MILLONES DE LEMPIRAS CON 00/100",
    );
    expect(() => amountInWordsLempiras(-100)).toThrow(DomainError);
  });
});
