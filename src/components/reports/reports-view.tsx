"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { BarChart3, CalendarClock, Download, FileCode2, FileSpreadsheet } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatHondurasDate } from "@/domain/sar/dates";
import { DMC_527_52_CONFIG, MonthlyIsvReport } from "@/domain/sar/exports";
import { formatLempiras } from "@/domain/sar/money";

const MONTHS = [
  { value: 1, label: "Enero" },
  { value: 2, label: "Febrero" },
  { value: 3, label: "Marzo" },
  { value: 4, label: "Abril" },
  { value: 5, label: "Mayo" },
  { value: 6, label: "Junio" },
  { value: 7, label: "Julio" },
  { value: 8, label: "Agosto" },
  { value: 9, label: "Septiembre" },
  { value: 10, label: "Octubre" },
  { value: 11, label: "Noviembre" },
  { value: 12, label: "Diciembre" },
];

interface LedgerRow {
  issueDate: string;
  documentTypeCode: "01" | "07" | "08";
  documentTypeName: string;
  documentNumber: string;
  cai: string;
  status: "EMITIDA" | "ANULADA";
  customerName: string;
  customerRtnOrId: string;
  exoneratedAmountCents: number;
  exemptAmountCents: number;
  zeroRateAmountCents: number;
  taxableBase15Cents: number;
  taxableBase18Cents: number;
  isv15Cents: number;
  isv18Cents: number;
  totalCents: number;
}

interface DmcPreviewRow {
  id: string;
  documentClass: string;
  supplierRtn: string;
  supplierName: string;
  cai: string;
  dmcDocumentNumber: string;
  issueDate: string;
  accountingDate: string;
  exemptAmountCents: number;
  exoneratedAmountCents: number;
  taxableBase15Cents: number;
  taxableBase18Cents: number;
  totalCents: number;
}

export function ReportsView({
  year,
  month,
  isvReport,
  ledgerRows,
  dmcRows,
}: {
  year: number;
  month: number;
  isvReport: MonthlyIsvReport;
  ledgerRows: LedgerRow[];
  dmcRows: DmcPreviewRow[];
}) {
  const router = useRouter();

  const updatePeriod = (nextYear: number, nextMonth: number) => {
    router.push(`/reportes?year=${nextYear}&month=${nextMonth}`);
  };

  const s = isvReport.summary;
  const years = [year - 1, year, year + 1];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reportes e ISV</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(month)}
            onValueChange={(v) => updatePeriod(year, Number.parseInt(v, 10))}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTHS.map((m) => (
                <SelectItem key={m.value} value={String(m.value)}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={String(year)}
            onValueChange={(v) => updatePeriod(Number.parseInt(v, 10), month)}
          >
            <SelectTrigger className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Vencimientos y botones de exportación */}
      <div className="flex flex-wrap gap-2" data-tour="reportes-period">
        <Button asChild size="sm" className="gap-1.5">
          <a href={`/api/exports/sales-ledger?year=${year}&month=${month}`}>
            <FileSpreadsheet className="h-4 w-4" />
            Exportar Libro de Ventas (CSV)
          </a>
        </Button>
        <Button asChild size="sm" variant="outline" className="gap-1.5">
          <a href={`/api/exports/dmc?year=${year}&month=${month}`}>
            <Download className="h-4 w-4" />
            Exportar Apoyo DMC 527-52 (CSV)
          </a>
        </Button>
        <Button asChild size="sm" variant="secondary" className="gap-1.5">
          <a href={`/api/exports/json?year=${year}&month=${month}`}>
            <FileCode2 className="h-4 w-4" />
            Exportar JSON Interno (No Oficial)
          </a>
        </Button>
      </div>

      {/* Resumen mensual de ISV */}
      <Card data-tour="reportes-isv">
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-5 w-5 text-primary" />
              Resumen Mensual de ISV ({MONTHS.find((m) => m.value === month)?.label} {year})
            </CardTitle>
            <div className="flex items-center gap-2 text-xs">
              <CalendarClock className="h-4 w-4 text-primary" />
              <span>
                Vencimiento ISV: <strong>{isvReport.isvDueDateFormatted}</strong> · DMC:{" "}
                <strong>{isvReport.dmcDueDateFormatted}</strong>
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Facturación bruta emitida</p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                {formatLempiras(s.grossInvoicedSalesCents)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Anuladas excluidas: {s.cancelledInvoicesCount}
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Notas Crédito / Débito</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-amber-800">
                NC: -{formatLempiras(s.creditNotesTotalCents)}
              </p>
              <p className="text-sm font-semibold tabular-nums text-blue-800">
                ND: +{formatLempiras(s.debitNotesTotalCents)}
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Ventas netas del período</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{formatLempiras(s.netSalesCents)}</p>
              <p className="text-[11px] text-muted-foreground">
                Exento: {formatLempiras(s.netExemptCents)} · Exon:{" "}
                {formatLempiras(s.netExoneratedCents)}
              </p>
            </div>
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="text-xs font-medium text-primary">Total Débito Fiscal ISV</p>
              <p className="mt-1 text-xl font-black tabular-nums text-primary">
                {formatLempiras(s.totalIsvDebitCents)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                15%: {formatLempiras(s.isv15DebitCents)} · 18%: {formatLempiras(s.isv18DebitCents)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="ventas" className="space-y-4" data-tour="reportes-tabs">
        <TabsList>
          <TabsTrigger value="ventas">Libro de Ventas ({ledgerRows.length})</TabsTrigger>
          <TabsTrigger value="dmc">Apoyo DMC 527-52 ({dmcRows.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="ventas">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Libro de ventas</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>N.º Documento</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead className="text-right">Base 15 %</TableHead>
                      <TableHead className="text-right">Base 18 %</TableHead>
                      <TableHead className="text-right">ISV Total</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledgerRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                          No hay documentos fiscales en este período.
                        </TableCell>
                      </TableRow>
                    ) : (
                      ledgerRows.map((row) => {
                        const sign =
                          row.status === "ANULADA"
                            ? 0
                            : row.documentTypeCode === "07"
                              ? -1
                              : 1;
                        return (
                          <TableRow key={`${row.documentTypeCode}-${row.documentNumber}`}>
                            <TableCell className="text-xs">
                              {formatHondurasDate(row.issueDate)}
                            </TableCell>
                            <TableCell className="text-xs">{row.documentTypeName}</TableCell>
                            <TableCell className="font-mono text-xs">{row.documentNumber}</TableCell>
                            <TableCell>
                              <Badge
                                variant={row.status === "ANULADA" ? "destructive" : "outline"}
                                className="text-[11px]"
                              >
                                {row.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">{row.customerName}</TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(sign * row.taxableBase15Cents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(sign * row.taxableBase18Cents)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatLempiras(sign * (row.isv15Cents + row.isv18Cents))}
                            </TableCell>
                            <TableCell className="text-right text-xs font-semibold tabular-nums">
                              {formatLempiras(sign * row.totalCents)}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="dmc">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                DMC — Hoja {DMC_527_52_CONFIG.sheetCode}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>600-Clase</TableHead>
                      <TableHead>200-RTN</TableHead>
                      <TableHead>7-CAI</TableHead>
                      <TableHead>8 / 71-N.º Doc</TableHead>
                      <TableHead>900-Emisión</TableHead>
                      <TableHead>100-Contable</TableHead>
                      <TableHead className="text-right">1511-Base 15%</TableHead>
                      <TableHead className="text-right">1611-Base 18%</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dmcRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                          No hay compras registradas en este período.
                        </TableCell>
                      </TableRow>
                    ) : (
                      dmcRows.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-xs">{p.documentClass}</TableCell>
                          <TableCell className="font-mono text-xs">{p.supplierRtn}</TableCell>
                          <TableCell className="max-w-[160px] truncate font-mono text-[11px]">
                            {p.cai || "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{p.dmcDocumentNumber}</TableCell>
                          <TableCell className="text-xs">{formatHondurasDate(p.issueDate)}</TableCell>
                          <TableCell className="text-xs">
                            {formatHondurasDate(p.accountingDate)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.taxableBase15Cents)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatLempiras(p.taxableBase18Cents)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
