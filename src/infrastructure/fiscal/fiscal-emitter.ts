import {
  CaiAllocatorPort,
  FiscalEmitterAdapter,
  FiscalMode,
} from "@/application/ports/fiscal-emitter";
import { Clock } from "@/application/ports/clock";
import { CaiThresholds } from "@/domain/sar/cai-authorization";
import { FiscalRulesConfig } from "@/domain/sar/invoice-rules";
import { CaiLocalAdapter } from "./cai-local-adapter";
import { SarElectronicInvoiceAdapter } from "./sar-electronic-invoice-adapter";

export function resolveFiscalMode(rawMode?: string | null): FiscalMode {
  if (rawMode === "SAR_ELECTRONIC_739_2026") {
    return "SAR_ELECTRONIC_739_2026";
  }
  return "CAI_LOCAL";
}

export function createFiscalEmitter(options: {
  mode?: FiscalMode;
  caiAllocator: CaiAllocatorPort;
  clock: Clock;
  fiscalConfig?: FiscalRulesConfig;
  caiThresholds?: CaiThresholds;
}): FiscalEmitterAdapter {
  const mode = options.mode ?? resolveFiscalMode(process.env.FISCAL_MODE);
  if (mode === "SAR_ELECTRONIC_739_2026") {
    return new SarElectronicInvoiceAdapter();
  }
  return new CaiLocalAdapter({
    caiAllocator: options.caiAllocator,
    clock: options.clock,
    fiscalConfig: options.fiscalConfig,
    caiThresholds: options.caiThresholds,
  });
}
