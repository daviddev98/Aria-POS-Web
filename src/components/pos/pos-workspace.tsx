"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  Printer,
  Save,
  ScanBarcode,
  Search,
  ShieldAlert,
  ShoppingCart,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { createCustomerAction, emitInvoiceAction } from "@/app/actions/fiscal-actions";
import { CaiTrafficBadge, TaxTreatmentBadge } from "@/components/cai/cai-traffic-badge";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { BarcodeScannerModal } from "@/components/pos/barcode-scanner-modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Separator } from "@/components/ui/separator";
import { findProductByScannedCode } from "@/domain/inventory/barcode";
import { formatMilliUnits } from "@/domain/inventory/stock";
import { PaymentMethod } from "@/domain/sales/cash-session";
import { CaiEvaluation } from "@/domain/sar/cai-authorization";
import { calculateInvoiceTotals } from "@/domain/sar/invoice-calculator";
import { CustomerFiscalType } from "@/domain/sar/invoice-rules";
import { formatLempiras, lempirasToCents } from "@/domain/sar/money";
import { TaxTreatment } from "@/domain/sar/tax";

interface PosProduct {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  unit: string;
  unitPriceCents: number;
  taxTreatment: TaxTreatment;
  priceIncludesIsv: boolean;
  stockMilliUnits: number;
}

interface PosCustomer {
  id: string;
  customerType: CustomerFiscalType;
  name: string;
  rtn: string | null;
  idType: string | null;
  idNumber: string | null;
  address: string | null;
  exemptPurchaseOrderNumber: string | null;
  exoneratedRegistryCertificate: string | null;
  sagRegistryNumber: string | null;
  creditDays: number;
}

interface CartItem {
  productId: string;
  sku: string;
  description: string;
  unit: string;
  quantity: string;
  unitPriceCents: number;
  taxTreatment: TaxTreatment;
  priceIncludesIsv: boolean;
  lineDiscountStr: string;
}

interface PaymentLine {
  id: string;
  method: PaymentMethod;
  amountStr: string;
  reference: string;
}

interface SavedPosDraft {
  id: string;
  savedAtIso: string;
  label: string;
  customerId: string;
  customerType: CustomerFiscalType;
  customerName: string;
  customerRtn: string;
  customerIdType: string;
  customerIdNumber: string;
  oceNumber: string;
  exoneratedCert: string;
  sagNumber: string;
  globalDiscountStr: string;
  cart: CartItem[];
}

const DRAFTS_STORAGE_KEY = "aria_pos_offline_drafts_v1";

function safeParseCents(str: string): number {
  const trimmed = str.trim();
  if (!trimmed) return 0;
  try {
    return lempirasToCents(trimmed);
  } catch {
    return 0;
  }
}

export function PosWorkspace({
  emissionPointId,
  fiscalMode,
  consumerFinalThresholdCents,
  openCashSession,
  caiEvaluation,
  activeCaiString,
  products,
  initialCustomers,
}: {
  emissionPointId: string;
  fiscalMode: string;
  consumerFinalThresholdCents: number;
  openCashSession: { id: string; cashierName: string } | null;
  caiEvaluation: CaiEvaluation | null;
  activeCaiString: string | null;
  products: PosProduct[];
  initialCustomers: PosCustomer[];
}) {
  const router = useRouter();
  const { activeUser } = useDemoUser();

  const [catalogProducts, setCatalogProducts] = useState<PosProduct[]>(products);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [customers, setCustomers] = useState<PosCustomer[]>(initialCustomers);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("TODOS");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [globalDiscountStr, setGlobalDiscountStr] = useState("");

  // Cliente y datos fiscales
  const defaultCustomer =
    initialCustomers.find((c) => c.customerType === "CONSUMIDOR_FINAL" && c.name === "CONSUMIDOR FINAL") ??
    initialCustomers[0];
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(defaultCustomer?.id ?? "CUSTOM");
  const [customerType, setCustomerType] = useState<CustomerFiscalType>(
    defaultCustomer?.customerType ?? "CONSUMIDOR_FINAL",
  );
  const [customerName, setCustomerName] = useState(defaultCustomer?.name ?? "CONSUMIDOR FINAL");
  const [customerRtn, setCustomerRtn] = useState(defaultCustomer?.rtn ?? "");
  const [customerIdType, setCustomerIdType] = useState(defaultCustomer?.idType ?? "DNI");
  const [customerIdNumber, setCustomerIdNumber] = useState(defaultCustomer?.idNumber ?? "");
  const [oceNumber, setOceNumber] = useState(defaultCustomer?.exemptPurchaseOrderNumber ?? "");
  const [exoneratedCert, setExoneratedCert] = useState(
    defaultCustomer?.exoneratedRegistryCertificate ?? "",
  );
  const [sagNumber, setSagNumber] = useState(defaultCustomer?.sagRegistryNumber ?? "");

  // Pagos mixtos
  const [payments, setPayments] = useState<PaymentLine[]>([
    { id: "p-1", method: "EFECTIVO", amountStr: "", reference: "" },
  ]);

  // Estados UI
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [issuedResult, setIssuedResult] = useState<{
    id: string;
    documentNumber: string;
    totalCents: number;
    changeCents: number;
  } | null>(null);

  // Borradores locales (offline)
  const [drafts, setDrafts] = useState<SavedPosDraft[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(DRAFTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedPosDraft[]) : [];
    } catch {
      return [];
    }
  });
  const [draftsDialogOpen, setDraftsDialogOpen] = useState(false);

  // Nuevo cliente rápido
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCustType, setNewCustType] = useState<CustomerFiscalType>("OBLIGADO_TRIBUTARIO");
  const [newCustName, setNewCustName] = useState("");
  const [newCustRtn, setNewCustRtn] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustOce, setNewCustOce] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(catalogProducts.map((p) => p.category)));
    return ["TODOS", ...unique];
  }, [catalogProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogProducts.filter((p) => {
      const matchesCat = selectedCategory === "TODOS" || p.category === selectedCategory;
      const matchesText =
        q.length === 0 ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ? p.barcode.toLowerCase().includes(q) : false);
      return matchesCat && matchesText;
    });
  }, [catalogProducts, search, selectedCategory]);

  // Cálculo fiscal vivo usando el dominio puro
  const liveCalc = useMemo(() => {
    if (cart.length === 0) return null;
    try {
      return calculateInvoiceTotals(
        cart.map((item) => ({
          productId: item.productId,
          sku: item.sku,
          description: item.description,
          quantity: item.quantity || "1",
          unitPriceCents: item.unitPriceCents,
          taxTreatment: item.taxTreatment,
          priceIncludesIsv: item.priceIncludesIsv,
          lineDiscountCents: safeParseCents(item.lineDiscountStr),
        })),
        safeParseCents(globalDiscountStr),
      );
    } catch {
      return null;
    }
  }, [cart, globalDiscountStr]);

  const totalCents = liveCalc?.totals.totalCents ?? 0;
  const exoneratedAmountCents = liveCalc?.totals.exoneratedAmountCents ?? 0;
  const requiresConsumerFinalId =
    customerType === "CONSUMIDOR_FINAL" && totalCents > consumerFinalThresholdCents;
  const requiresExonerationData = exoneratedAmountCents > 0;

  // Resumen de pagos ingresados
  const paymentSummary = useMemo(() => {
    let cashCents = 0;
    let nonCashCents = 0;
    for (const p of payments) {
      const amt = safeParseCents(p.amountStr);
      if (p.method === "EFECTIVO") cashCents += amt;
      else nonCashCents += amt;
    }
    const totalPaidCents = cashCents + nonCashCents;
    const remainingCents = Math.max(0, totalCents - totalPaidCents);
    const changeCents =
      totalPaidCents > totalCents && nonCashCents <= totalCents ? totalPaidCents - totalCents : 0;
    return { cashCents, nonCashCents, totalPaidCents, remainingCents, changeCents };
  }, [payments, totalCents]);

  const handleSelectCustomer = (id: string) => {
    setSelectedCustomerId(id);
    setFieldErrors({});
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCustomerType(found.customerType);
      setCustomerName(found.name);
      setCustomerRtn(found.rtn ?? "");
      setCustomerIdType(found.idType ?? "DNI");
      setCustomerIdNumber(found.idNumber ?? "");
      setOceNumber(found.exemptPurchaseOrderNumber ?? "");
      setExoneratedCert(found.exoneratedRegistryCertificate ?? "");
      setSagNumber(found.sagRegistryNumber ?? "");
    }
  };

  const addToCart = (product: PosProduct) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = Number.parseFloat(existing.quantity) + 1;
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: String(nextQty) } : i,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          description: product.name,
          unit: product.unit,
          quantity: "1",
          unitPriceCents: product.unitPriceCents,
          taxTreatment: product.taxTreatment,
          priceIncludesIsv: product.priceIncludesIsv,
          lineDiscountStr: "",
        },
      ];
    });
  };

  const updateCartItem = (productId: string, patch: Partial<CartItem>) => {
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, ...patch } : i)));
  };

  const removeCartItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const addProductById = (productId: string) => {
    const found = catalogProducts.find((p) => p.id === productId);
    if (found) addToCart(found);
  };

  const updateScannerQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      removeCartItem(productId);
      return;
    }
    updateCartItem(productId, { quantity: String(nextQty) });
  };

  const handleBarcodeAssigned = (productId: string, barcode: string) => {
    setCatalogProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, barcode } : p)),
    );
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !search.trim()) return;
    const matched = findProductByScannedCode(catalogProducts, search);
    if (matched) {
      e.preventDefault();
      addToCart(matched);
      setSearch("");
      toast.success(`${matched.name} agregado al carrito.`);
    }
  };

  const fillExactPayment = () => {
    if (totalCents <= 0) return;
    const formatted = (totalCents / 100).toFixed(2);
    setPayments([{ id: `p-${Date.now()}`, method: "EFECTIVO", amountStr: formatted, reference: "" }]);
  };

  const addPaymentRow = () => {
    const remaining = paymentSummary.remainingCents;
    setPayments((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        method: "TARJETA",
        amountStr: remaining > 0 ? (remaining / 100).toFixed(2) : "",
        reference: "",
      },
    ]);
  };

  const saveOfflineDraft = () => {
    if (cart.length === 0) {
      toast.warning("Agregue al menos un producto antes de guardar en espera.");
      return;
    }
    const nextDraft: SavedPosDraft = {
      id: `draft-${Date.now()}`,
      savedAtIso: new Date().toISOString(),
      label: `${customerName || "CONSUMIDOR FINAL"} · ${formatLempiras(totalCents)}`,
      customerId: selectedCustomerId,
      customerType,
      customerName,
      customerRtn,
      customerIdType,
      customerIdNumber,
      oceNumber,
      exoneratedCert,
      sagNumber,
      globalDiscountStr,
      cart,
    };
    const updated = [nextDraft, ...drafts];
    setDrafts(updated);
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(updated));
    setCart([]);
    setGlobalDiscountStr("");
    setPayments([{ id: `p-${Date.now()}`, method: "EFECTIVO", amountStr: "", reference: "" }]);
    toast.success("Venta guardada localmente en espera (no consume correlativo fiscal).");
  };

  const restoreDraft = (draft: SavedPosDraft) => {
    setSelectedCustomerId(draft.customerId);
    setCustomerType(draft.customerType);
    setCustomerName(draft.customerName);
    setCustomerRtn(draft.customerRtn);
    setCustomerIdType(draft.customerIdType);
    setCustomerIdNumber(draft.customerIdNumber);
    setOceNumber(draft.oceNumber);
    setExoneratedCert(draft.exoneratedCert);
    setSagNumber(draft.sagNumber);
    setGlobalDiscountStr(draft.globalDiscountStr);
    setCart(draft.cart);
    const remaining = drafts.filter((d) => d.id !== draft.id);
    setDrafts(remaining);
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(remaining));
    setDraftsDialogOpen(false);
    toast.info("Borrador restaurado en el POS.");
  };

  const deleteDraft = (id: string) => {
    const remaining = drafts.filter((d) => d.id !== id);
    setDrafts(remaining);
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(remaining));
  };

  const handleCreateQuickCustomer = async () => {
    setCreatingCustomer(true);
    const res = await createCustomerAction({
      customerType: newCustType,
      name: newCustName,
      rtn: newCustRtn || null,
      phone: newCustPhone || null,
      exemptPurchaseOrderNumber: newCustOce || null,
      creditLimitCents: 1_000_000,
      creditDays: 30,
    });
    setCreatingCustomer(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    const created: PosCustomer = {
      id: res.data.id,
      customerType: res.data.customerType as CustomerFiscalType,
      name: res.data.name,
      rtn: res.data.rtn,
      idType: res.data.idType,
      idNumber: res.data.idNumber,
      address: null,
      exemptPurchaseOrderNumber: res.data.exemptPurchaseOrderNumber,
      exoneratedRegistryCertificate: res.data.exoneratedRegistryCertificate,
      sagRegistryNumber: res.data.sagRegistryNumber,
      creditDays: res.data.creditDays,
    };
    setCustomers((prev) => [...prev, created]);
    handleSelectCustomer(created.id);
    setNewCustOpen(false);
    setNewCustName("");
    setNewCustRtn("");
    setNewCustPhone("");
    setNewCustOce("");
    toast.success("Cliente registrado y seleccionado.");
  };

  const handleEmitInvoice = async () => {
    setFieldErrors({});
    setGeneralError(null);

    if (cart.length === 0) {
      setGeneralError("Agregue al menos un producto al carrito.");
      return;
    }

    const validPayments = payments
      .map((p) => ({
        method: p.method,
        amountCents: safeParseCents(p.amountStr),
        reference: p.reference.trim() || null,
      }))
      .filter((p) => p.amountCents > 0);

    // Si el cajero no llenó el monto y solo hay 1 línea de pago, asumimos pago exacto
    const finalPayments =
      validPayments.length === 0 && payments.length === 1 && totalCents > 0
        ? [{ method: payments[0]!.method, amountCents: totalCents, reference: payments[0]!.reference.trim() || null }]
        : validPayments;

    setSubmitting(true);
    const res = await emitInvoiceAction({
      userId: activeUser.id,
      emissionPointId,
      cashSessionId: openCashSession?.id ?? null,
      customerId: selectedCustomerId !== "CUSTOM" ? selectedCustomerId : null,
      customerType,
      customerName: customerName.trim() || null,
      customerRtn: customerRtn.trim() || null,
      customerIdType: customerIdType.trim() || null,
      customerIdNumber: customerIdNumber.trim() || null,
      exemptPurchaseOrderNumber: oceNumber.trim() || null,
      exoneratedRegistryCertificate: exoneratedCert.trim() || null,
      sagRegistryNumber: sagNumber.trim() || null,
      currency: "HNL",
      globalDiscountCents: safeParseCents(globalDiscountStr),
      lines: cart.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        description: item.description,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        taxTreatment: item.taxTreatment,
        priceIncludesIsv: item.priceIncludesIsv,
        lineDiscountCents: safeParseCents(item.lineDiscountStr),
      })),
      payments: finalPayments,
    });
    setSubmitting(false);

    if (!res.ok) {
      setGeneralError(res.error);
      if (res.issues) {
        const mapped: Record<string, string> = {};
        for (const issue of res.issues) {
          mapped[issue.field] = issue.message;
        }
        setFieldErrors(mapped);
      }
      toast.error(res.error);
      return;
    }

    setIssuedResult(res.data);
    setCart([]);
    setGlobalDiscountStr("");
    setPayments([{ id: `p-${Date.now()}`, method: "EFECTIVO", amountStr: "", reference: "" }]);
    toast.success(`Factura ${res.data.documentNumber} emitida correctamente.`);
    router.refresh();
  };

  const isCaiBlocked = !caiEvaluation || !caiEvaluation.canEmit || fiscalMode === "SAR_ELECTRONIC_739_2026";

  return (
    <div className="space-y-4">
      {/* Encabezado POS + estado CAI y borradores */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Punto de Venta (POS)</h1>
          <p className="text-xs text-muted-foreground">
            {activeCaiString ? `CAI activo: ${activeCaiString}` : "Sin CAI activo"} ·{" "}
            {openCashSession
              ? `Caja abierta (${openCashSession.cashierName})`
              : "Caja cerrada (puede emitir o abrir turno en Caja)"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-tour="pos-drafts">
          {caiEvaluation ? (
            <CaiTrafficBadge status={caiEvaluation.trafficLight} />
          ) : (
            <CaiTrafficBadge status="BLOQUEADO" />
          )}
          <Button
            type="button"
            size="sm"
            data-tour="pos-scanner"
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
            onClick={() => setScannerOpen(true)}
          >
            <Camera className="h-4 w-4" />
            Escanear cámara
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => setDraftsDialogOpen(true)}
          >
            <Clock className="h-4 w-4" />
            En espera ({drafts.length})
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={saveOfflineDraft}>
            <Save className="h-4 w-4" />
            Guardar borrador
          </Button>
        </div>
      </div>

      {/* Bloqueo automático si CAI venció, se agotó o modo 739-2026 */}
      {isCaiBlocked && (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Emisión fiscal bloqueada automáticamente</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              {fiscalMode === "SAR_ELECTRONIC_739_2026"
                ? "El modo SAR_ELECTRONIC_739_2026 está pendiente de protocolos técnicos oficiales del SAR. Cambie a CAI_LOCAL en Semáforo CAI."
                : caiEvaluation?.blockMessage ??
                  "No existe una autorización CAI activa para Factura (01) en este punto de emisión."}
            </span>
            <Button asChild variant="outline" size="sm" className="bg-white text-red-900">
              <Link href="/cai">Ir a Semáforo CAI</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Catálogo rápido de productos */}
        <div className="space-y-3 lg:col-span-7" data-tour="pos-catalog">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Buscar por nombre, SKU o escanear código de barras + Enter..."
                    className="pl-9"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 gap-1.5 border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100"
                  onClick={() => setScannerOpen(true)}
                >
                  <ScanBarcode className="h-4 w-4" />
                  <span className="sm:hidden lg:inline">Cámara</span>
                </Button>
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger className="w-full sm:w-52">
                    <SelectValue placeholder="Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid max-h-[640px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product)}
                    className="flex flex-col justify-between rounded-lg border bg-card p-3 text-left transition-all hover:border-primary hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {product.sku}
                          {product.barcode ? ` · ${product.barcode}` : ""}
                        </span>
                        <TaxTreatmentBadge treatment={product.taxTreatment} />
                      </div>
                      <p className="line-clamp-2 text-sm font-medium leading-snug">
                        {product.name}
                      </p>
                    </div>
                    <div className="mt-3 flex items-end justify-between">
                      <div>
                        <p className="text-base font-bold tabular-nums text-primary">
                          {formatLempiras(product.unitPriceCents)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {product.priceIncludesIsv ? "ISV incl." : "+ ISV"} · Stock:{" "}
                          {formatMilliUnits(product.stockMilliUnits)} {product.unit}
                        </p>
                      </div>
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <Plus className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Panel derecho: Cliente + Carrito + Totales + Pagos */}
        <div className="space-y-4 lg:col-span-5">
          {/* Cliente y cumplimiento pre-emisión */}
          <Card data-tour="pos-customer">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">Cliente y datos fiscales</CardTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => setNewCustOpen(true)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Nuevo
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Cliente registrado</Label>
                  <Select value={selectedCustomerId} onValueChange={handleSelectCustomer}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Seleccionar cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      {customers.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.name} {c.rtn ? `(${c.rtn})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Tipo fiscal</Label>
                  <Select
                    value={customerType}
                    onValueChange={(v) => setCustomerType(v as CustomerFiscalType)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CONSUMIDOR_FINAL">Consumidor Final</SelectItem>
                      <SelectItem value="OBLIGADO_TRIBUTARIO">Obligado Tributario (RTN)</SelectItem>
                      <SelectItem value="EXONERADO">Adquirente Exonerado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Alerta regla L 10,000.00 */}
              {requiresConsumerFinalId && (
                <Alert className="border-amber-300 bg-amber-50 text-amber-950">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle className="text-xs font-semibold">
                    Regla de {formatLempiras(consumerFinalThresholdCents)} (Acuerdo 481-2017, art. 11)
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Esta venta a consumidor final excede {formatLempiras(consumerFinalThresholdCents)}.
                    Debe consignar nombres y apellidos, tipo y número de identificación del cliente.
                  </AlertDescription>
                </Alert>
              )}

              {(customerType !== "CONSUMIDOR_FINAL" || requiresConsumerFinalId) && (
                <div className="space-y-2 rounded-md border bg-muted/30 p-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="pos-cust-name" className="text-xs">
                      Nombre o razón social *
                    </Label>
                    <Input
                      id="pos-cust-name"
                      className="h-8 text-xs"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nombre completo o razón social"
                    />
                    {fieldErrors.customerName && (
                      <p className="text-[11px] font-medium text-red-600">
                        {fieldErrors.customerName}
                      </p>
                    )}
                  </div>

                  {customerType === "OBLIGADO_TRIBUTARIO" && (
                    <div className="space-y-1">
                      <Label htmlFor="pos-cust-rtn" className="text-xs">
                        RTN del cliente (14 dígitos sin guiones) *
                      </Label>
                      <Input
                        id="pos-cust-rtn"
                        className="h-8 font-mono text-xs"
                        value={customerRtn}
                        onChange={(e) => setCustomerRtn(e.target.value)}
                        placeholder="08019015442211"
                      />
                      {fieldErrors.customerRtn && (
                        <p className="text-[11px] font-medium text-red-600">
                          {fieldErrors.customerRtn}
                        </p>
                      )}
                    </div>
                  )}

                  {requiresConsumerFinalId && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Tipo de ID *</Label>
                        <Select value={customerIdType} onValueChange={setCustomerIdType}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="DNI">DNI</SelectItem>
                            <SelectItem value="PASAPORTE">Pasaporte</SelectItem>
                            <SelectItem value="CARNE_RESIDENTE">Carné Residente</SelectItem>
                            <SelectItem value="RTN">RTN</SelectItem>
                          </SelectContent>
                        </Select>
                        {fieldErrors.customerIdType && (
                          <p className="text-[11px] font-medium text-red-600">
                            {fieldErrors.customerIdType}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pos-cust-idnum" className="text-xs">
                          N.º Identificación *
                        </Label>
                        <Input
                          id="pos-cust-idnum"
                          className="h-8 font-mono text-xs"
                          value={customerIdNumber}
                          onChange={(e) => setCustomerIdNumber(e.target.value)}
                          placeholder="0801199012345"
                        />
                        {fieldErrors.customerIdNumber && (
                          <p className="text-[11px] font-medium text-red-600">
                            {fieldErrors.customerIdNumber}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Campos obligatorios de exoneración (art. 11.4) */}
              {(customerType === "EXONERADO" || requiresExonerationData) && (
                <div className="space-y-2 rounded-md border border-teal-200 bg-teal-50/50 p-2.5">
                  <p className="text-xs font-semibold text-teal-900">
                    Respaldo de exoneración (art. 11.4 — al menos uno obligatorio)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-[11px]">N.º OCE</Label>
                      <Input
                        className="h-7 bg-white text-xs"
                        value={oceNumber}
                        onChange={(e) => setOceNumber(e.target.value)}
                        placeholder="OCE-2026-..."
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Constancia Exon.</Label>
                      <Input
                        className="h-7 bg-white text-xs"
                        value={exoneratedCert}
                        onChange={(e) => setExoneratedCert(e.target.value)}
                        placeholder="CRE-SAR-..."
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Registro SAG</Label>
                      <Input
                        className="h-7 bg-white text-xs"
                        value={sagNumber}
                        onChange={(e) => setSagNumber(e.target.value)}
                        placeholder="SAG-HN-..."
                      />
                    </div>
                  </div>
                  {fieldErrors.exemptPurchaseOrderNumber && (
                    <p className="text-[11px] font-medium text-red-600">
                      {fieldErrors.exemptPurchaseOrderNumber}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Carrito */}
          <Card data-tour="pos-cart">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <ShoppingCart className="h-4 w-4" />
                  Detalle de venta ({cart.length})
                </CardTitle>
                {cart.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-muted-foreground"
                    onClick={() => setCart([])}
                  >
                    Vaciar
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {cart.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                  Haga clic en los productos del catálogo para armar la factura.
                </div>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="rounded-md border bg-muted/20 p-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.description}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatLempiras(item.unitPriceCents)} / {item.unit}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={() => removeCartItem(item.productId)}
                          aria-label={`Quitar ${item.description}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[10px] text-muted-foreground">
                            Cantidad ({item.unit})
                          </Label>
                          <Input
                            className="h-7 text-xs tabular-nums"
                            value={item.quantity}
                            onChange={(e) =>
                              updateCartItem(item.productId, { quantity: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-muted-foreground">
                            Desc. línea (L)
                          </Label>
                          <Input
                            className="h-7 text-xs tabular-nums"
                            placeholder="0.00"
                            value={item.lineDiscountStr}
                            onChange={(e) =>
                              updateCartItem(item.productId, { lineDiscountStr: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Descuento global + desglose ISV */}
              {liveCalc && (
                <>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <Label htmlFor="global-disc" className="text-xs text-muted-foreground">
                      Descuento global (L)
                    </Label>
                    <Input
                      id="global-disc"
                      className="h-7 w-28 text-right text-xs tabular-nums"
                      placeholder="0.00"
                      value={globalDiscountStr}
                      onChange={(e) => setGlobalDiscountStr(e.target.value)}
                    />
                  </div>

                  <Separator />

                  <div className="space-y-1 text-xs tabular-nums">
                    {liveCalc.totals.discountsAndRebatesCents > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Descuentos y rebajas</span>
                        <span>-{formatLempiras(liveCalc.totals.discountsAndRebatesCents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span>{formatLempiras(liveCalc.totals.subtotalCents)}</span>
                    </div>
                    {liveCalc.totals.exoneratedAmountCents > 0 && (
                      <div className="flex justify-between text-teal-700">
                        <span>Importe exonerado</span>
                        <span>{formatLempiras(liveCalc.totals.exoneratedAmountCents)}</span>
                      </div>
                    )}
                    {liveCalc.totals.exemptAmountCents > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Importe exento</span>
                        <span>{formatLempiras(liveCalc.totals.exemptAmountCents)}</span>
                      </div>
                    )}
                    {liveCalc.totals.zeroRateAmountCents > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Importe tasa cero (0 %)</span>
                        <span>{formatLempiras(liveCalc.totals.zeroRateAmountCents)}</span>
                      </div>
                    )}
                    {liveCalc.totals.taxableBase15Cents > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Base gravada 15 %</span>
                        <span>{formatLempiras(liveCalc.totals.taxableBase15Cents)}</span>
                      </div>
                    )}
                    {liveCalc.totals.taxableBase18Cents > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Base gravada 18 %</span>
                        <span>{formatLempiras(liveCalc.totals.taxableBase18Cents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">ISV 15 %</span>
                      <span>{formatLempiras(liveCalc.totals.isv15Cents)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">ISV 18 %</span>
                      <span>{formatLempiras(liveCalc.totals.isv18Cents)}</span>
                    </div>
                    <Separator className="my-1.5" />
                    <div className="flex justify-between text-base font-bold">
                      <span>Total a pagar</span>
                      <span className="text-primary">{formatLempiras(liveCalc.totals.totalCents)}</span>
                    </div>
                  </div>
                </>
              )}

              {/* Pagos mixtos */}
              <Separator />
              <div className="space-y-2" data-tour="pos-payments">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <CreditCard className="h-3.5 w-3.5" />
                    Pagos (mixto o único)
                  </span>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={fillExactPayment}
                    >
                      Exacto
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={addPaymentRow}
                    >
                      + Otro método
                    </Button>
                  </div>
                </div>

                {payments.map((p, idx) => (
                  <div key={p.id} className="grid grid-cols-12 gap-1.5">
                    <div className="col-span-4">
                      <Select
                        value={p.method}
                        onValueChange={(v) =>
                          setPayments((prev) =>
                            prev.map((row) =>
                              row.id === p.id ? { ...row, method: v as PaymentMethod } : row,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="EFECTIVO">Efectivo</SelectItem>
                          <SelectItem value="TARJETA">Tarjeta</SelectItem>
                          <SelectItem value="TRANSFERENCIA">Transf.</SelectItem>
                          <SelectItem value="CREDITO">Crédito</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-4">
                      <Input
                        className="h-8 text-right text-xs tabular-nums"
                        placeholder={
                          idx === 0 && totalCents > 0 ? (totalCents / 100).toFixed(2) : "0.00"
                        }
                        value={p.amountStr}
                        onChange={(e) =>
                          setPayments((prev) =>
                            prev.map((row) =>
                              row.id === p.id ? { ...row, amountStr: e.target.value } : row,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        className="h-8 text-xs"
                        placeholder="Ref."
                        value={p.reference}
                        onChange={(e) =>
                          setPayments((prev) =>
                            prev.map((row) =>
                              row.id === p.id ? { ...row, reference: e.target.value } : row,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="col-span-1 flex items-center justify-end">
                      {payments.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            setPayments((prev) => prev.filter((row) => row.id !== p.id))
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}

                {paymentSummary.changeCents > 0 && (
                  <div className="flex justify-between rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
                    <span>Cambio a devolver (efectivo):</span>
                    <span className="tabular-nums">{formatLempiras(paymentSummary.changeCents)}</span>
                  </div>
                )}

                {generalError && (
                  <Alert variant="destructive" className="py-2">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{generalError}</AlertDescription>
                  </Alert>
                )}

                <Button
                  type="button"
                  className="w-full gap-2"
                  size="lg"
                  disabled={submitting || cart.length === 0 || isCaiBlocked}
                  onClick={handleEmitInvoice}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting
                    ? "Validando y emitiendo..."
                    : `Emitir Factura (${formatLempiras(totalCents)})`}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de factura emitida */}
      <Dialog open={!!issuedResult} onOpenChange={(o) => !o && setIssuedResult(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              Factura emitida
            </DialogTitle>
          </DialogHeader>
          {issuedResult && (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Correlativo SAR:</span>
                <span className="font-mono font-bold">{issuedResult.documentNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total facturado:</span>
                <span className="font-bold tabular-nums">
                  {formatLempiras(issuedResult.totalCents)}
                </span>
              </div>
              {issuedResult.changeCents > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Cambio entregado:</span>
                  <span className="font-bold tabular-nums">
                    {formatLempiras(issuedResult.changeCents)}
                  </span>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" onClick={() => setIssuedResult(null)}>
              Nueva venta
            </Button>
            {issuedResult && (
              <Button asChild className="gap-2">
                <Link href={`/facturas/${issuedResult.id}`}>
                  <Printer className="h-4 w-4" />
                  Ver e imprimir (Carta / 80 mm)
                </Link>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal borradores en espera */}
      <Dialog open={draftsDialogOpen} onOpenChange={setDraftsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ventas en espera</DialogTitle>
          </DialogHeader>
          {drafts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No hay borradores guardados.
            </p>
          ) : (
            <div className="space-y-2">
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-md border p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">{d.label}</p>
                    <p className="text-muted-foreground">{d.cart.length} línea(s)</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => restoreDraft(d)}>
                      Restaurar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => deleteDraft(d.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal nuevo cliente rápido */}
      <Dialog open={newCustOpen} onOpenChange={setNewCustOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo cliente</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Tipo fiscal</Label>
              <Select
                value={newCustType}
                onValueChange={(v) => setNewCustType(v as CustomerFiscalType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OBLIGADO_TRIBUTARIO">Obligado Tributario (RTN)</SelectItem>
                  <SelectItem value="EXONERADO">Exonerado (OCE / Constancia / SAG)</SelectItem>
                  <SelectItem value="CONSUMIDOR_FINAL">Consumidor Final identificado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Nombre o razón social *</Label>
              <Input
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Ej. Ferretería Santa Rosa, S.A."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>RTN (14 dígitos)</Label>
                <Input
                  value={newCustRtn}
                  onChange={(e) => setNewCustRtn(e.target.value)}
                  placeholder="08019022113344"
                />
              </div>
              <div className="space-y-1">
                <Label>Teléfono (WhatsApp)</Label>
                <Input
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="9988-7766"
                />
              </div>
            </div>
            {newCustType === "EXONERADO" && (
              <div className="space-y-1">
                <Label>N.º Orden de Compra Exenta (OCE)</Label>
                <Input
                  value={newCustOce}
                  onChange={(e) => setNewCustOce(e.target.value)}
                  placeholder="OCE-2026-00500"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewCustOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={creatingCustomer} onClick={handleCreateQuickCustomer}>
              {creatingCustomer ? "Guardando..." : "Guardar cliente"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Escáner de cámara continuo estilo minisúper */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        userId={activeUser.id}
        products={catalogProducts}
        cart={cart}
        totalCents={totalCents}
        onAddProduct={addProductById}
        onUpdateQty={updateScannerQty}
        onClearCart={() => setCart([])}
        onBarcodeAssigned={handleBarcodeAssigned}
      />
    </div>
  );
}
