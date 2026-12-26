"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock3, FileCode2, PlayCircle, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  getElectronicDraftJsonAction,
  testElectronicAdapterAction,
} from "@/app/actions/fiscal-actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { SAR_DOCUMENT_TYPE_LIST } from "@/domain/sar/document-types";
import { SAR_INVOICE_LABELS } from "@/domain/sar/labels";
import { formatLempiras } from "@/domain/sar/money";

interface InvoiceSummary {
  id: string;
  documentNumber: string;
  customerNameSnapshot: string;
  issueDateHonduras: string;
  totalCents: number;
}

export function Electronic739View({
  fiscalMode,
  invoices,
  initialInvoiceId,
  initialDraftJson,
}: {
  fiscalMode: string;
  invoices: InvoiceSummary[];
  initialInvoiceId: string;
  initialDraftJson: string;
}) {
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(initialInvoiceId);
  const [draftJson, setDraftJson] = useState(initialDraftJson);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [adapterResponse, setAdapterResponse] = useState<string | null>(null);

  const handleSelectInvoice = async (id: string) => {
    setSelectedInvoiceId(id);
    setLoadingDraft(true);
    const res = await getElectronicDraftJsonAction(id);
    setLoadingDraft(false);
    if (res.ok) {
      setDraftJson(res.data);
    } else {
      toast.error(res.error);
    }
  };

  const handleTestAdapter = async () => {
    const res = await testElectronicAdapterAction();
    if (res.ok) {
      setAdapterResponse(res.data.expectedPendingMessage);
      toast.info(res.data.expectedPendingMessage);
    } else {
      toast.error(res.error);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Preparación Acuerdo 739-2026 (Factura Electrónica SAR)
          </h1>
        </div>
        <Badge className="w-fit bg-primary text-primary-foreground">
          Modo: {fiscalMode === "SAR_ELECTRONIC_739_2026" ? "Electrónica 739-2026" : "CAI Local"}
        </Badge>
      </div>

      <Alert className="border-amber-300 bg-amber-50 text-amber-950" data-tour="a739-status">
        <Clock3 className="h-4 w-4" />
        <AlertTitle>Incorporación gradual — Modo CAI vigente</AlertTitle>
        <AlertDescription className="text-xs">
          El SAR aún no ha publicado los protocolos técnicos ni el calendario obligatorio del
          Acuerdo 739-2026 (arts. 57 y 58). Mientras tanto, la emisión continúa bajo régimen CAI.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2" data-tour="a739-rules">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Lo ya establecido en el Acuerdo 739-2026
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              • <strong>Sistemas de Autorización de Emisión Electrónica (arts. 4 y 54):</strong>{" "}
              interacción vía API con el SAR para crear, transmitir, autorizar y resguardar
              documentos electrónicos.
            </p>
            <p>
              • <strong>Firma Electrónica Avanzada y CAEE (art. 35-A):</strong> firma del emisor +
              CAEE (generado por sistema propio o por un PSE autorizado).
            </p>
            <p>
              • <strong>Transmisión máxima en 24 horas (arts. 39 y 54):</strong> solo son válidos
              los documentos recibidos y procesados por el SAR.
            </p>
            <p>
              • <strong>Representación gráfica (art. 35-B):</strong> incluye CAEE, URL de consulta
              y la leyenda legal:{" "}
              <em>&ldquo;{SAR_INVOICE_LABELS.electronicGraphicLegend739}&rdquo;</em>.
            </p>
            <p>
              • <strong>Requisitos de software (art. 54-A):</strong> integración con
              inventario/contabilidad, auditoría, persistencia inmediata, capacidad de generar
              archivos JSON e informar si existe pago electrónico.
            </p>
            <p>
              • <strong>Prohibición vigente (arts. 47 y 53-A):</strong> Recibos por Honorarios
              (04) y Constancias de Donación (06) se emiten exclusivamente en la Oficina Virtual del
              SAR.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Pendiente de publicación oficial del SAR
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-muted-foreground">
            <ul className="list-disc space-y-1.5 pl-4">
              <li>Acuerdo de obligatoriedad, calendario por tipo de contribuyente y lista de piloto.</li>
              <li>JSON Schema oficial y catálogos fiscales normalizados.</li>
              <li>Algoritmo oficial de generación del CAEE y formato de la URL de consulta.</li>
              <li>Endpoints oficiales de API, autenticación y certificado de firma electrónica.</li>
              <li>Plazo exacto de transmisión dentro del tope legal de 24 horas.</li>
            </ul>

            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="font-semibold text-foreground">
                Estado del módulo de emisión electrónica
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 gap-1.5"
                onClick={handleTestAdapter}
              >
                <PlayCircle className="h-4 w-4" />
                Probar conexión 739-2026
              </Button>
              {adapterResponse && (
                <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 font-mono text-[11px] text-amber-950">
                  {adapterResponse}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Catálogo oficial 01..10 */}
      <Card data-tour="a739-catalog">
        <CardHeader>
          <CardTitle className="text-base">
            Catálogo oficial de tipos de documento (Acuerdo 481-2017 y restricción 739-2026)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Estado en Aria</TableHead>
                  <TableHead>Nota regulatoria</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SAR_DOCUMENT_TYPE_LIST.map((doc) => (
                  <TableRow key={doc.code}>
                    <TableCell className="font-mono font-bold">{doc.code}</TableCell>
                    <TableCell className="font-medium">{doc.name}</TableCell>
                    <TableCell>
                      {doc.forbiddenVirtualOfficeOnly ? (
                        <Badge variant="destructive">PROHIBIDO — Solo Oficina Virtual SAR</Badge>
                      ) : doc.allowedInMvp ? (
                        <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                          Habilitado
                        </Badge>
                      ) : (
                        <Badge variant="secondary">No habilitado</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{doc.notes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Visor de borrador JSON NO_OFICIAL */}
      <Card data-tour="a739-json">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileCode2 className="h-5 w-5 text-primary" />
              Vista previa JSON (Borrador no oficial)
            </CardTitle>
            {invoices.length > 0 && (
              <Select value={selectedInvoiceId} onValueChange={handleSelectInvoice}>
                <SelectTrigger className="w-72 text-xs">
                  <SelectValue placeholder="Seleccionar factura" />
                </SelectTrigger>
                <SelectContent>
                  {invoices.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id} className="text-xs">
                      {inv.documentNumber} · {inv.customerNameSnapshot.slice(0, 20)} (
                      {formatLempiras(inv.totalCents)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <pre className="max-h-[460px] overflow-auto rounded-lg border bg-slate-950 p-4 font-mono text-xs text-slate-100">
            {loadingDraft
              ? "Generando borrador JSON..."
              : draftJson || "Emita una factura para visualizar su borrador JSON interno."}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
