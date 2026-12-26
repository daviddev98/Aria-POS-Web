"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Settings2, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  createCaiAuthorizationAction,
  toggleCaiAuthorizationAction,
  updateFiscalConfigAction,
} from "@/app/actions/fiscal-actions";
import { CaiTrafficBadge } from "@/components/cai/cai-traffic-badge";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CaiEvaluation, UnusedRangeNotice } from "@/domain/sar/cai-authorization";
import { lempirasToCents } from "@/domain/sar/money";

interface CaiRow {
  id: string;
  cai: string;
  documentTypeCode: string;
  documentTypeName: string;
  rangeStart: number;
  rangeEnd: number;
  nextCorrelative: number;
  expirationDate: string;
  isActive: boolean;
  evaluation: CaiEvaluation;
  unusedNotice: UnusedRangeNotice;
}

interface CompanyConfig {
  fiscalMode: "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";
  consumerFinalThresholdCents: number;
  caiWarnPercent: number;
  caiCritPercent: number;
  caiWarnDays: number;
  caiCritDays: number;
  emissionModality: "AUTOIMPRESOR" | "IMPRENTA";
  printerName: string;
  printerRtn: string;
  printerCertificate: string;
}

export function CaiManagement({
  emissionPointId,
  emissionPointLabel,
  authorizations,
  companyConfig,
}: {
  emissionPointId: string;
  emissionPointLabel: string;
  authorizations: CaiRow[];
  companyConfig: CompanyConfig;
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [newOpen, setNewOpen] = useState(false);
  const [docType, setDocType] = useState("01");
  const [cai, setCai] = useState("");
  const [rangeStart, setRangeStart] = useState("501");
  const [rangeEnd, setRangeEnd] = useState("1000");
  const [expDate, setExpDate] = useState("2027-06-30");
  const [saving, setSaving] = useState(false);

  // Configuración fiscal
  const [fiscalMode, setFiscalMode] = useState(companyConfig.fiscalMode);
  const [thresholdStr, setThresholdStr] = useState(
    (companyConfig.consumerFinalThresholdCents / 100).toFixed(2),
  );
  const [warnPct, setWarnPct] = useState(String(companyConfig.caiWarnPercent));
  const [critPct, setCritPct] = useState(String(companyConfig.caiCritPercent));
  const [warnDays, setWarnDays] = useState(String(companyConfig.caiWarnDays));
  const [critDays, setCritDays] = useState(String(companyConfig.caiCritDays));
  const [modality, setModality] = useState(companyConfig.emissionModality);
  const [printerName, setPrinterName] = useState(companyConfig.printerName);
  const [printerRtn, setPrinterRtn] = useState(companyConfig.printerRtn);
  const [printerCert, setPrinterCert] = useState(companyConfig.printerCertificate);

  const handleCreateCai = async () => {
    setSaving(true);
    const res = await createCaiAuthorizationAction({
      userId: activeUser.id,
      emissionPointId,
      documentTypeCode: docType,
      cai,
      rangeStart: Number.parseInt(rangeStart, 10),
      rangeEnd: Number.parseInt(rangeEnd, 10),
      expirationDate: expDate,
      activateImmediately: true,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`CAI ${res.data.cai} registrado y activado.`);
    setNewOpen(false);
    setCai("");
    router.refresh();
  };

  const handleToggle = async (id: string, activate: boolean) => {
    const res = await toggleCaiAuthorizationAction({
      caiId: id,
      userId: activeUser.id,
      activate,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(activate ? "Autorización CAI activada." : "Autorización CAI desactivada.");
    router.refresh();
  };

  const handleSaveConfig = async () => {
    let thresholdCents = 1_000_000;
    try {
      thresholdCents = lempirasToCents(thresholdStr);
    } catch {
      toast.error("Umbral de consumidor final inválido.");
      return;
    }

    setSaving(true);
    const res = await updateFiscalConfigAction({
      userId: activeUser.id,
      fiscalMode,
      consumerFinalThresholdCents: thresholdCents,
      caiWarnPercent: Number.parseInt(warnPct, 10),
      caiCritPercent: Number.parseInt(critPct, 10),
      caiWarnDays: Number.parseInt(warnDays, 10),
      caiCritDays: Number.parseInt(critDays, 10),
      emissionModality: modality,
      printerName: printerName.trim() || null,
      printerRtn: printerRtn.trim() || null,
      printerCertificate: printerCert.trim() || null,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Configuración fiscal actualizada y registrada en bitácora.");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Semáforo CAI</h1>
          <p className="text-sm text-muted-foreground">{emissionPointLabel}</p>
        </div>
        <Button
          size="sm"
          className="gap-1.5"
          data-tour="cai-new-btn"
          onClick={() => setNewOpen(true)}
        >
          <Plus className="h-4 w-4" />
          Registrar nueva autorización CAI
        </Button>
      </div>

      {/* Tabla de autorizaciones CAI */}
      <Card data-tour="cai-table">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Autorizaciones CAI
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Documento</TableHead>
                  <TableHead>CAI</TableHead>
                  <TableHead>Rango autorizado</TableHead>
                  <TableHead>Disponibles</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead>Semáforo</TableHead>
                  <TableHead className="text-right">Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {authorizations.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-sm font-medium">
                      <Badge variant="outline" className="mr-1.5 font-mono">
                        {row.documentTypeCode}
                      </Badge>
                      {row.documentTypeName}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.cai}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {row.evaluation.rangeStartFormatted}
                      <br />
                      al {row.evaluation.rangeEndFormatted}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      <span className="font-semibold">{row.evaluation.remainingCount}</span> /{" "}
                      {row.evaluation.totalRange} ({row.evaluation.remainingPercentInteger}%)
                    </TableCell>
                    <TableCell className="text-xs">
                      <p>{row.evaluation.expirationDateFormatted}</p>
                      <p className="text-muted-foreground">
                        {row.evaluation.daysRemaining >= 0
                          ? `${row.evaluation.daysRemaining} día(s)`
                          : `Vencido (${Math.abs(row.evaluation.daysRemaining)} d)`}
                      </p>
                    </TableCell>
                    <TableCell>
                      <CaiTrafficBadge status={row.evaluation.trafficLight} />
                    </TableCell>
                    <TableCell className="text-right">
                      {row.isActive ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggle(row.id, false)}
                        >
                          Desactivar
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleToggle(row.id, true)}
                        >
                          Activar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Avisos art. 42 */}
          <div className="mt-4 space-y-2">
            {authorizations
              .filter((a) => a.unusedNotice.hasUnusedDocuments)
              .map((a) => (
                <Alert key={a.id} className="border-amber-200 bg-amber-50/70">
                  <ShieldAlert className="h-4 w-4 text-amber-700" />
                  <AlertTitle className="text-xs font-semibold">
                    Aviso art. 42 — Documentos no utilizados ({a.cai})
                  </AlertTitle>
                  <AlertDescription className="text-xs">{a.unusedNotice.message}</AlertDescription>
                </Alert>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Parámetros fiscales configurables */}
      <Card data-tour="cai-config">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 className="h-5 w-5 text-primary" />
            Parámetros fiscales
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <Label>Modo de emisión</Label>
              <Select
                value={fiscalMode}
                onValueChange={(v) =>
                  setFiscalMode(v as "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CAI_LOCAL">CAI Local (Acuerdo 481-2017)</SelectItem>
                  <SelectItem value="SAR_ELECTRONIC_739_2026">
                    Factura Electrónica 739-2026 (Pendiente SAR)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Umbral Consumidor Final (L)</Label>
              <Input value={thresholdStr} onChange={(e) => setThresholdStr(e.target.value)} />
            </div>

            <div className="space-y-1">
              <Label>Modalidad de factura</Label>
              <Select
                value={modality}
                onValueChange={(v) => setModality(v as "AUTOIMPRESOR" | "IMPRENTA")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AUTOIMPRESOR">Autoimpresor / Computarizado</SelectItem>
                  <SelectItem value="IMPRENTA">Preimpresa (Imprenta RFI)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Semáforo Amarillo (% rango ≤)</Label>
              <Input type="number" value={warnPct} onChange={(e) => setWarnPct(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Semáforo Rojo (% rango ≤)</Label>
              <Input type="number" value={critPct} onChange={(e) => setCritPct(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Amarillo (días ≤)</Label>
                <Input
                  type="number"
                  value={warnDays}
                  onChange={(e) => setWarnDays(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Rojo (días ≤)</Label>
                <Input
                  type="number"
                  value={critDays}
                  onChange={(e) => setCritDays(e.target.value)}
                />
              </div>
            </div>
          </div>

          {modality === "IMPRENTA" && (
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Nombre de imprenta</Label>
                <Input value={printerName} onChange={(e) => setPrinterName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">RTN imprenta</Label>
                <Input value={printerRtn} onChange={(e) => setPrinterRtn(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">N.º Certificado RFI</Label>
                <Input value={printerCert} onChange={(e) => setPrinterCert(e.target.value)} />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button disabled={saving} onClick={handleSaveConfig}>
              {saving ? "Guardando..." : "Guardar configuración fiscal"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Nueva autorización CAI */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nueva autorización CAI</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Tipo de documento permitido</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="01">01 — Factura</SelectItem>
                  <SelectItem value="07">07 — Nota de Crédito</SelectItem>
                  <SelectItem value="08">08 — Nota de Débito</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>CAI *</Label>
              <Input
                className="font-mono"
                value={cai}
                onChange={(e) => setCai(e.target.value)}
                placeholder="19AB25-ED1000-1D76E0-632D08-14ACAF-9D"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Rango inicial</Label>
                <Input
                  type="number"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Rango final</Label>
                <Input
                  type="number"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Fecha límite de emisión</Label>
              <Input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleCreateCai}>
              {saving ? "Guardando..." : "Guardar y activar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
