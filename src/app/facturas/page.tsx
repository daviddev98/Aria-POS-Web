import Link from "next/link";
import { FileMinus2, FilePlus2, FileText, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatLempiras } from "@/domain/sar/money";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function InvoicesListPage() {
  const [invoices, creditNotes, debitNotes] = await Promise.all([
    prisma.invoice.findMany({
      include: {
        creditNotes: { select: { id: true, totalCents: true, status: true } },
        debitNotes: { select: { id: true, totalCents: true, status: true } },
      },
      orderBy: [{ issuedAt: "desc" }],
    }),
    prisma.creditNote.findMany({
      orderBy: [{ issuedAt: "desc" }],
    }),
    prisma.debitNote.findMany({
      orderBy: [{ issuedAt: "desc" }],
    }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Facturas y Notas</h1>
        </div>
        <Button asChild size="sm">
          <Link href="/pos">Emitir nueva factura (POS)</Link>
        </Button>
      </div>

      <Tabs defaultValue="facturas" className="space-y-4">
        <TabsList data-tour="facturas-tabs">
          <TabsTrigger value="facturas" className="gap-1.5">
            <FileText className="h-4 w-4" />
            Facturas 01 ({invoices.length})
          </TabsTrigger>
          <TabsTrigger value="credito" className="gap-1.5">
            <FileMinus2 className="h-4 w-4" />
            Notas de Crédito 07 ({creditNotes.length})
          </TabsTrigger>
          <TabsTrigger value="debito" className="gap-1.5">
            <FilePlus2 className="h-4 w-4" />
            Notas de Débito 08 ({debitNotes.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="facturas">
          <Card data-tour="facturas-table">
            <CardHeader>
              <CardTitle className="text-base">Facturas (01)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>N.º Correlativo</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Cliente / RTN</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Notas</TableHead>
                      <TableHead className="text-right">ISV</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-xs font-semibold">
                          {inv.documentNumber}
                        </TableCell>
                        <TableCell className="text-xs">
                          {formatHondurasDate(inv.issueDateHonduras)}
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{inv.customerNameSnapshot}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {inv.customerRtnSnapshot
                              ? `RTN: ${inv.customerRtnSnapshot}`
                              : inv.customerIdNumberSnapshot
                                ? `${inv.customerIdTypeSnapshot ?? "ID"}: ${inv.customerIdNumberSnapshot}`
                                : inv.customerTypeSnapshot}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={inv.status === "ANULADA" ? "destructive" : "secondary"}
                            className={
                              inv.status === "EMITIDA"
                                ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                : undefined
                            }
                          >
                            {inv.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {inv.creditNotes.length > 0 && (
                            <span className="mr-1.5 text-amber-700">
                              NC: {inv.creditNotes.length}
                            </span>
                          )}
                          {inv.debitNotes.length > 0 && (
                            <span className="text-blue-700">ND: {inv.debitNotes.length}</span>
                          )}
                          {inv.creditNotes.length === 0 && inv.debitNotes.length === 0 && "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatLempiras(inv.totalTaxCents)}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {formatLempiras(inv.totalCents)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="sm" className="gap-1.5">
                            <Link href={`/facturas/${inv.id}`}>
                              <Printer className="h-3.5 w-3.5" />
                              Detalle / Imprimir
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="credito">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notas de Crédito (07)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>N.º Nota</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Factura origen</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead className="text-right">Total acreditado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {creditNotes.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                          No hay notas de crédito emitidas.
                        </TableCell>
                      </TableRow>
                    ) : (
                      creditNotes.map((cn) => (
                        <TableRow key={cn.id}>
                          <TableCell className="font-mono text-xs font-semibold">
                            {cn.documentNumber}
                          </TableCell>
                          <TableCell className="text-xs">
                            {formatHondurasDate(cn.issueDateHonduras)}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/facturas/${cn.originInvoiceId}`}
                              className="font-mono text-xs text-primary hover:underline"
                            >
                              {cn.originDocumentNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="text-sm">{cn.customerNameSnapshot}</TableCell>
                          <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                            {cn.reason}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums text-amber-800">
                            -{formatLempiras(cn.totalCents)}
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

        <TabsContent value="debito">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notas de Débito (08)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>N.º Nota</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Factura origen</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead className="text-right">Total debitado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {debitNotes.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                          No hay notas de débito emitidas.
                        </TableCell>
                      </TableRow>
                    ) : (
                      debitNotes.map((dn) => (
                        <TableRow key={dn.id}>
                          <TableCell className="font-mono text-xs font-semibold">
                            {dn.documentNumber}
                          </TableCell>
                          <TableCell className="text-xs">
                            {formatHondurasDate(dn.issueDateHonduras)}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/facturas/${dn.originInvoiceId}`}
                              className="font-mono text-xs text-primary hover:underline"
                            >
                              {dn.originDocumentNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="text-sm">{dn.customerNameSnapshot}</TableCell>
                          <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                            {dn.reason}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums text-blue-800">
                            +{formatLempiras(dn.totalCents)}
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
