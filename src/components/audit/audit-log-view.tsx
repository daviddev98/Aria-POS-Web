"use client";

import React, { useMemo, useState } from "react";
import { BookOpenCheck, CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { verifyAuditChainAction } from "@/app/actions/fiscal-actions";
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
import { formatHondurasDateTime } from "@/domain/sar/dates";

interface AuditEntryRow {
  id: string;
  sequence: number;
  eventType: string;
  entityType: string;
  entityId: string;
  payloadJson: string;
  previousHash: string;
  hash: string;
  createdAtIso: string;
  actorName: string | null;
}

interface VerificationState {
  valid: boolean;
  checkedCount: number;
  brokenAtSequence?: number;
  reason?: string;
}

export function AuditLogView({
  entries,
  initialVerification,
}: {
  entries: AuditEntryRow[];
  initialVerification: VerificationState;
}) {
  const [filterType, setFilterType] = useState("TODOS");
  const [verification, setVerification] = useState<VerificationState>(initialVerification);
  const [verifying, setVerifying] = useState(false);

  const eventTypes = useMemo(() => {
    return ["TODOS", ...Array.from(new Set(entries.map((e) => e.eventType)))];
  }, [entries]);

  const filtered = useMemo(() => {
    if (filterType === "TODOS") return entries;
    return entries.filter((e) => e.eventType === filterType);
  }, [entries, filterType]);

  const handleVerify = async () => {
    setVerifying(true);
    const res = await verifyAuditChainAction();
    setVerifying(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setVerification(res.data);
    if (res.data.valid) {
      toast.success(`Cadena verificada: ${res.data.checkedCount} registros íntegros.`);
    } else {
      toast.error(res.data.reason ?? "Se detectó alteración en la bitácora.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bitácora de Auditoría</h1>
        </div>
        <Button
          size="sm"
          className="gap-1.5"
          data-tour="audit-verify"
          disabled={verifying}
          onClick={handleVerify}
        >
          <ShieldCheck className="h-4 w-4" />
          {verifying ? "Verificando cadena..." : "Verificar integridad"}
        </Button>
      </div>

      {verification.valid ? (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-950">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <AlertTitle>Cadena de auditoría íntegra</AlertTitle>
          <AlertDescription className="text-xs">
            Se recalcularon y verificaron <strong>{verification.checkedCount}</strong> enlaces SHA-256
            consecutivos desde el bloque GENESIS sin alteraciones ni registros eliminados.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>
            Alteración detectada en la secuencia #{verification.brokenAtSequence}
          </AlertTitle>
          <AlertDescription className="text-xs">{verification.reason}</AlertDescription>
        </Alert>
      )}

      <Card data-tour="audit-table">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpenCheck className="h-5 w-5 text-primary" />
            Eventos registrados ({filtered.length})
          </CardTitle>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {eventTypes.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Fecha (HN)</TableHead>
                  <TableHead>Evento</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Detalle (payload)</TableHead>
                  <TableHead>Hash SHA-256</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-mono text-xs font-bold">#{entry.sequence}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {formatHondurasDateTime(new Date(entry.createdAtIso))}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {entry.eventType}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{entry.actorName ?? "Sistema"}</TableCell>
                    <TableCell className="max-w-md truncate font-mono text-[11px] text-muted-foreground">
                      {entry.payloadJson}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-600">
                      <span title={entry.hash}>{entry.hash.slice(0, 14)}…</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
