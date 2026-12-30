"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Package, Search } from "lucide-react";
import { TaxTreatmentBadge } from "@/components/cai/cai-traffic-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { formatMilliUnits, isLowStock } from "@/domain/inventory/stock";
import { formatLempiras } from "@/domain/sar/money";

interface ProductRow {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  unit: string;
  unitPriceCents: number;
  taxTreatment: string;
  priceIncludesIsv: boolean;
  stockMilliUnits: number;
  minStockMilliUnits: number;
}

export function InventoryView({ products }: { products: ProductRow[] }) {
  const [search, setSearch] = useState("");
  const [taxFilter, setTaxFilter] = useState("TODOS");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const lowCount = products.filter((p) => isLowStock(p.stockMilliUnits, p.minStockMilliUnits)).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (taxFilter !== "TODOS" && p.taxTreatment !== taxFilter) return false;
      if (onlyLowStock && !isLowStock(p.stockMilliUnits, p.minStockMilliUnits)) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.sku.toLowerCase().includes(q) &&
        !(p.barcode && p.barcode.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [products, search, taxFilter, onlyLowStock]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Inventario</h1>
      </div>

      <Card>
        <CardHeader className="pb-3" data-tour="inventory-filters">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Package className="h-5 w-5 text-primary" />
                Catálogo y existencias ({filtered.length} de {products.length})
              </CardTitle>
            <Button
              variant={onlyLowStock ? "destructive" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setOnlyLowStock((v) => !v)}
            >
              <AlertTriangle className="h-4 w-4" />
              Stock bajo ({lowCount})
            </Button>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por nombre, SKU o código de barras..."
                className="pl-9"
              />
            </div>
            <Select value={taxFilter} onValueChange={setTaxFilter}>
              <SelectTrigger className="w-full sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos los tratamientos</SelectItem>
                <SelectItem value="GRAVADO_15">Gravado 15 %</SelectItem>
                <SelectItem value="GRAVADO_18">Gravado 18 %</SelectItem>
                <SelectItem value="EXENTO">Exento</SelectItem>
                <SelectItem value="EXONERADO">Exonerado</SelectItem>
                <SelectItem value="TASA_CERO">Tasa Cero (0 %)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent data-tour="inventory-table">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU / Código de barras</TableHead>
                  <TableHead>Producto</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Tratamiento</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Existencia</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => {
                  const low = isLowStock(p.stockMilliUnits, p.minStockMilliUnits);
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">
                        <p className="font-semibold">{p.sku}</p>
                        {p.barcode && (
                          <p className="text-[11px] text-muted-foreground">{p.barcode}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-sm font-medium">{p.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.category}</TableCell>
                      <TableCell>
                        <TaxTreatmentBadge treatment={p.taxTreatment} />
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        <p className="font-semibold">{formatLempiras(p.unitPriceCents)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {p.priceIncludesIsv ? "ISV incluido" : "+ ISV"}
                        </p>
                      </TableCell>
                      <TableCell className="text-right text-sm font-semibold tabular-nums">
                        {formatMilliUnits(p.stockMilliUnits)} {p.unit}
                      </TableCell>
                      <TableCell>
                        {low ? (
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-900"
                          >
                            Bajo (mín. {formatMilliUnits(p.minStockMilliUnits)})
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-emerald-200 bg-emerald-50 text-emerald-700"
                          >
                            Normal
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
