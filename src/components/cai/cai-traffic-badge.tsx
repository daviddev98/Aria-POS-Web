import { Badge } from "@/components/ui/badge";
import { CaiTrafficLight } from "@/domain/sar/cai-authorization";
import { cn } from "@/lib/utils";

const TRAFFIC_STYLES: Record<CaiTrafficLight, { label: string; className: string; dot: string }> = {
  VERDE: {
    label: "Vigente (Verde)",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dot: "bg-emerald-500",
  },
  AMARILLO: {
    label: "Preventivo (Amarillo)",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  ROJO: {
    label: "Crítico (Rojo)",
    className: "border-orange-200 bg-orange-50 text-orange-800",
    dot: "bg-orange-600",
  },
  BLOQUEADO: {
    label: "Bloqueado",
    className: "border-red-300 bg-red-50 text-red-800",
    dot: "bg-red-600",
  },
};

export function CaiTrafficBadge({ status }: { status: CaiTrafficLight }) {
  const style = TRAFFIC_STYLES[status];
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-medium", style.className)}>
      <span className={cn("h-2 w-2 rounded-full", style.dot)} />
      {style.label}
    </Badge>
  );
}

export function TaxTreatmentBadge({ treatment }: { treatment: string }) {
  const styles: Record<string, { label: string; className: string }> = {
    GRAVADO_15: { label: "ISV 15 %", className: "bg-blue-50 text-blue-700 border-blue-200" },
    GRAVADO_18: { label: "ISV 18 %", className: "bg-purple-50 text-purple-700 border-purple-200" },
    EXENTO: { label: "Exento", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    EXONERADO: { label: "Exonerado", className: "bg-teal-50 text-teal-700 border-teal-200" },
    TASA_CERO: { label: "Tasa 0 %", className: "bg-slate-100 text-slate-700 border-slate-200" },
  };
  const s = styles[treatment] ?? {
    label: treatment,
    className: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", s.className)}>
      {s.label}
    </Badge>
  );
}
