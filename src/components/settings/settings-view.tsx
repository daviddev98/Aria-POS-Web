"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  Lock,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  createUserAction,
  toggleUserActiveAction,
  updateGeneralSettingsAction,
  updateModuleVisibilityAction,
  updateUserAction,
} from "@/app/actions/fiscal-actions";
import { useDemoUser } from "@/components/layout/demo-user-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { lempirasToCents } from "@/domain/sar/money";
import {
  APP_MODULE_GROUPS,
  applyModulePreset,
  AUTH_PROVIDER_LABELS,
  AuthProviderType,
  createDefaultModuleVisibilityConfig,
  getVisibilitySummary,
  isGroupVisible,
  isModuleVisible,
  isSectionVisible,
  MODULE_PRESET_LABELS,
  ModulePresetId,
  ModuleVisibilityConfig,
  serializeModuleVisibilityConfig,
  toggleGroupVisibility,
  toggleModuleVisibility,
  toggleSectionVisibility,
  USER_ROLE_META,
  UserRole,
} from "@/domain/settings/module-visibility";

interface CompanySettingsData {
  id: string;
  rtn: string;
  legalName: string;
  tradeName: string;
  headquartersAddress: string;
  phone: string;
  email: string;
  fiscalMode: "CAI_LOCAL" | "SAR_ELECTRONIC_739_2026";
  emissionModality: "AUTOIMPRESOR" | "IMPRENTA";
  printerName: string;
  printerRtn: string;
  printerCertificate: string;
  consumerFinalThresholdCents: number;
  caiWarnPercent: number;
  caiCritPercent: number;
  caiWarnDays: number;
  caiCritDays: number;
  socialCapitalCents: number;
  priorLegalReserveCents: number;
  openingCashCents: number;
  applySolidarityContribution: boolean;
  defaultCurrency: string;
  timezone: string;
  showQuickPosButton: boolean;
  enableGuidedTours: boolean;
  isDemoMode: boolean;
}

interface UserProfileItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  jobTitle: string | null;
  department: string | null;
  authProvider: AuthProviderType;
  externalAuthId: string | null;
  notes: string | null;
  isActive: boolean;
  createdAtIso: string;
}

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  ADMINISTRADOR: "border-indigo-200 bg-indigo-50 text-indigo-800",
  SUPERVISOR: "border-amber-200 bg-amber-50 text-amber-800",
  CAJERO: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

export function SettingsView({
  initialTab,
  company,
  initialModuleVisibility,
  users,
}: {
  initialTab: "general" | "modulos" | "usuarios";
  company: CompanySettingsData;
  initialModuleVisibility: ModuleVisibilityConfig;
  users: UserProfileItem[];
}) {
  const router = useRouter();
  const { activeUser, setActiveUserId } = useDemoUser();

  const [tab, setTab] = useState<"general" | "modulos" | "usuarios">(initialTab);
  const [saving, setSaving] = useState(false);

  // --- Estado: Parámetros Generales ---
  const [rtn, setRtn] = useState(company.rtn);
  const [legalName, setLegalName] = useState(company.legalName);
  const [tradeName, setTradeName] = useState(company.tradeName);
  const [headquartersAddress, setHeadquartersAddress] = useState(company.headquartersAddress);
  const [phone, setPhone] = useState(company.phone);
  const [email, setEmail] = useState(company.email);
  const [fiscalMode, setFiscalMode] = useState<"CAI_LOCAL" | "SAR_ELECTRONIC_739_2026">(
    company.fiscalMode,
  );
  const [emissionModality, setEmissionModality] = useState<"AUTOIMPRESOR" | "IMPRENTA">(
    company.emissionModality,
  );
  const [printerName, setPrinterName] = useState(company.printerName);
  const [printerRtn, setPrinterRtn] = useState(company.printerRtn);
  const [printerCertificate, setPrinterCertificate] = useState(company.printerCertificate);
  const [thresholdStr, setThresholdStr] = useState(
    (company.consumerFinalThresholdCents / 100).toFixed(2),
  );
  const [caiWarnPercent, setCaiWarnPercent] = useState(String(company.caiWarnPercent));
  const [caiCritPercent, setCaiCritPercent] = useState(String(company.caiCritPercent));
  const [caiWarnDays, setCaiWarnDays] = useState(String(company.caiWarnDays));
  const [caiCritDays, setCaiCritDays] = useState(String(company.caiCritDays));
  const [capitalStr, setCapitalStr] = useState((company.socialCapitalCents / 100).toFixed(2));
  const [reserveStr, setReserveStr] = useState((company.priorLegalReserveCents / 100).toFixed(2));
  const [openingCashStr, setOpeningCashStr] = useState(
    (company.openingCashCents / 100).toFixed(2),
  );
  const [applySolidarity, setApplySolidarity] = useState(company.applySolidarityContribution);
  const [showQuickPosButton, setShowQuickPosButton] = useState(company.showQuickPosButton);
  const [enableGuidedTours, setEnableGuidedTours] = useState(company.enableGuidedTours);
  const [isDemoMode, setIsDemoMode] = useState(company.isDemoMode);

  // --- Estado: Mapa de Módulos y Paneles ---
  const [moduleConfig, setModuleConfig] = useState<ModuleVisibilityConfig>(initialModuleVisibility);
  const visibilitySummary = useMemo(() => getVisibilitySummary(moduleConfig), [moduleConfig]);
  const hasModuleChanges = useMemo(
    () =>
      serializeModuleVisibilityConfig(moduleConfig) !==
      serializeModuleVisibilityConfig(initialModuleVisibility),
    [moduleConfig, initialModuleVisibility],
  );

  // --- Estado: Panel de Usuarios ---
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"TODOS" | UserRole>("TODOS");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | "ACTIVOS" | "INACTIVOS">("TODOS");

  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfileItem | null>(null);
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uRole, setURole] = useState<UserRole>("CAJERO");
  const [uPhone, setUPhone] = useState("");
  const [uJobTitle, setUJobTitle] = useState("");
  const [uDepartment, setUDepartment] = useState("");
  const [uAuthProvider, setUAuthProvider] = useState<AuthProviderType>("LOCAL");
  const [uExternalAuthId, setUExternalAuthId] = useState("");
  const [uNotes, setUNotes] = useState("");

  const activeUsersCount = useMemo(() => users.filter((u) => u.isActive).length, [users]);
  const activeProfile = useMemo(
    () => users.find((u) => u.id === activeUser.id) ?? null,
    [users, activeUser.id],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "TODOS" && u.role !== roleFilter) return false;
      if (statusFilter === "ACTIVOS" && !u.isActive) return false;
      if (statusFilter === "INACTIVOS" && u.isActive) return false;
      if (q.length > 0) {
        const hay =
          `${u.name} ${u.email} ${u.jobTitle ?? ""} ${u.department ?? ""} ${u.phone ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userSearch, roleFilter, statusFilter]);

  const handleSaveGeneral = async () => {
    let consumerFinalThresholdCents = 0;
    let socialCapitalCents = 0;
    let priorLegalReserveCents = 0;
    let openingCashCents = 0;
    try {
      consumerFinalThresholdCents = lempirasToCents(thresholdStr);
      socialCapitalCents = lempirasToCents(capitalStr);
      priorLegalReserveCents = lempirasToCents(reserveStr);
      openingCashCents = lempirasToCents(openingCashStr);
    } catch {
      toast.error("Revise los montos monetarios ingresados.");
      return;
    }

    setSaving(true);
    const res = await updateGeneralSettingsAction({
      userId: activeUser.id,
      rtn,
      legalName,
      tradeName,
      headquartersAddress,
      phone,
      email,
      fiscalMode,
      emissionModality,
      printerName: emissionModality === "IMPRENTA" ? printerName.trim() || null : null,
      printerRtn: emissionModality === "IMPRENTA" ? printerRtn.trim() || null : null,
      printerCertificate:
        emissionModality === "IMPRENTA" ? printerCertificate.trim() || null : null,
      consumerFinalThresholdCents,
      caiWarnPercent: Number.parseInt(caiWarnPercent, 10) || 20,
      caiCritPercent: Number.parseInt(caiCritPercent, 10) || 5,
      caiWarnDays: Number.parseInt(caiWarnDays, 10) || 30,
      caiCritDays: Number.parseInt(caiCritDays, 10) || 7,
      socialCapitalCents,
      priorLegalReserveCents,
      openingCashCents,
      applySolidarityContribution: applySolidarity,
      showQuickPosButton,
      enableGuidedTours,
      isDemoMode,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Parámetros generales guardados correctamente.");
    router.refresh();
  };

  const handleSaveModules = async () => {
    setSaving(true);
    const res = await updateModuleVisibilityAction({
      userId: activeUser.id,
      hiddenGroups: moduleConfig.hiddenGroups,
      hiddenModules: moduleConfig.hiddenModules,
      hiddenSections: moduleConfig.hiddenSections,
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success("Mapa de módulos y paneles actualizado.");
    router.refresh();
  };

  const openCreateUser = () => {
    setEditingUser(null);
    setUName("");
    setUEmail("");
    setURole("CAJERO");
    setUPhone("");
    setUJobTitle("");
    setUDepartment("");
    setUAuthProvider("LOCAL");
    setUExternalAuthId("");
    setUNotes("");
    setUserDialogOpen(true);
  };

  const openEditUser = (u: UserProfileItem) => {
    setEditingUser(u);
    setUName(u.name);
    setUEmail(u.email);
    setURole(u.role);
    setUPhone(u.phone ?? "");
    setUJobTitle(u.jobTitle ?? "");
    setUDepartment(u.department ?? "");
    setUAuthProvider(u.authProvider);
    setUExternalAuthId(u.externalAuthId ?? "");
    setUNotes(u.notes ?? "");
    setUserDialogOpen(true);
  };

  const handleSaveUser = async () => {
    setSaving(true);
    const res = editingUser
      ? await updateUserAction({
          actorUserId: activeUser.id,
          targetUserId: editingUser.id,
          name: uName,
          email: uEmail,
          role: uRole,
          phone: uPhone.trim() || null,
          jobTitle: uJobTitle.trim() || null,
          department: uDepartment.trim() || null,
          authProvider: uAuthProvider,
          externalAuthId: uExternalAuthId.trim() || null,
          notes: uNotes.trim() || null,
        })
      : await createUserAction({
          actorUserId: activeUser.id,
          name: uName,
          email: uEmail,
          role: uRole,
          phone: uPhone.trim() || null,
          jobTitle: uJobTitle.trim() || null,
          department: uDepartment.trim() || null,
          authProvider: uAuthProvider,
          externalAuthId: uExternalAuthId.trim() || null,
          notes: uNotes.trim() || null,
        });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(editingUser ? "Usuario actualizado." : "Usuario creado correctamente.");
    setUserDialogOpen(false);
    router.refresh();
  };

  const handleToggleUserStatus = async (u: UserProfileItem) => {
    const res = await toggleUserActiveAction({
      actorUserId: activeUser.id,
      targetUserId: u.id,
      isActive: !u.isActive,
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data.isActive ? "Usuario reactivado." : "Usuario desactivado.");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Configuración</h1>
        <Badge variant="outline" className="w-fit font-mono text-xs">
          {company.defaultCurrency} · {company.timezone}
        </Badge>
      </div>

      {/* KPIs de estado general */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-tour="cfg-kpis">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Empresa emisora
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="truncate text-base font-bold">{company.tradeName}</div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">RTN: {company.rtn}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Mapa de módulos activos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {visibilitySummary.visibleModules} / {visibilitySummary.totalModules}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {visibilitySummary.visibleSections}/{visibilitySummary.totalSections} paneles en
              portada
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Panel de usuarios
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-emerald-700">
              {activeUsersCount} / {users.length}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sesión: {activeUser.name} ({activeUser.role})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Régimen y entorno
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" className="text-xs">
                {company.fiscalMode === "SAR_ELECTRONIC_739_2026"
                  ? "Electrónica 739-2026"
                  : "CAI Local"}
              </Badge>
              <Badge
                variant="outline"
                className={
                  company.isDemoMode
                    ? "border-amber-300 bg-amber-50 text-xs text-amber-800"
                    : "border-emerald-300 bg-emerald-50 text-xs text-emerald-700"
                }
              >
                {company.isDemoMode ? "Modo Demo" : "Producción"}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Modalidad: {company.emissionModality}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pestañas principales */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as "general" | "modulos" | "usuarios")}
        className="space-y-4"
        data-tour="cfg-tabs"
      >
        <TabsList>
          <TabsTrigger value="general" className="gap-1.5">
            <SlidersHorizontal className="h-4 w-4" />
            Parámetros generales
          </TabsTrigger>
          <TabsTrigger value="modulos" className="gap-1.5">
            <LayoutGrid className="h-4 w-4" />
            Mapa de módulos
            {hasModuleChanges && (
              <span className="ml-1 h-2 w-2 rounded-full bg-amber-500" aria-hidden />
            )}
          </TabsTrigger>
          <TabsTrigger value="usuarios" className="gap-1.5">
            <Users className="h-4 w-4" />
            Panel de usuarios ({users.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PARÁMETROS GENERALES */}
        <TabsContent value="general" className="space-y-4" data-tour="cfg-general-form">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Empresa Emisora */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Settings className="h-4 w-4 text-primary" />
                  Datos generales de la empresa
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>RTN (14 dígitos) *</Label>
                    <Input
                      className="font-mono"
                      value={rtn}
                      onChange={(e) => setRtn(e.target.value)}
                      maxLength={14}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Teléfono *</Label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Razón social *</Label>
                  <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Nombre comercial *</Label>
                  <Input value={tradeName} onChange={(e) => setTradeName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Correo electrónico *</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Dirección Casa Matriz *</Label>
                  <Textarea
                    rows={2}
                    value={headquartersAddress}
                    onChange={(e) => setHeadquartersAddress(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Preferencias del App */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  Preferencias de la aplicación y contabilidad
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="cfg-quick-pos"
                      checked={showQuickPosButton}
                      onCheckedChange={(v) => setShowQuickPosButton(v === true)}
                    />
                    <Label htmlFor="cfg-quick-pos" className="text-xs font-normal">
                      Mostrar botón rápido &ldquo;Abrir POS&rdquo; en la barra superior
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="cfg-guided-tours"
                      checked={enableGuidedTours}
                      onCheckedChange={(v) => setEnableGuidedTours(v === true)}
                    />
                    <Label htmlFor="cfg-guided-tours" className="text-xs font-normal">
                      Activar guías interactivas automáticas en la primera visita a cada módulo
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="cfg-demo-mode"
                      checked={isDemoMode}
                      onCheckedChange={(v) => setIsDemoMode(v === true)}
                    />
                    <Label htmlFor="cfg-demo-mode" className="text-xs font-normal">
                      Etiquetar operación como entorno DEMO (desactivar al enlazar datos reales)
                    </Label>
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Capital social (L)</Label>
                    <Input value={capitalStr} onChange={(e) => setCapitalStr(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Reserva legal previa (L)</Label>
                    <Input value={reserveStr} onChange={(e) => setReserveStr(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Caja inicial (L)</Label>
                    <Input
                      value={openingCashStr}
                      onChange={(e) => setOpeningCashStr(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Checkbox
                    id="cfg-solidarity"
                    checked={applySolidarity}
                    onCheckedChange={(v) => setApplySolidarity(v === true)}
                  />
                  <Label htmlFor="cfg-solidarity" className="text-xs font-normal">
                    Calcular Aportación Solidaria 5 % sobre renta neta gravable &gt; L 1,000,000.00
                  </Label>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Parámetros Fiscales SAR */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-primary" />
                Parámetros fiscales SAR y semáforo CAI
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1">
                  <Label>Modo de emisión fiscal</Label>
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
                        Factura Electrónica (Acuerdo 739-2026)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>Modalidad de impresión</Label>
                  <Select
                    value={emissionModality}
                    onValueChange={(v) => setEmissionModality(v as "AUTOIMPRESOR" | "IMPRENTA")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTOIMPRESOR">Autoimpresor</SelectItem>
                      <SelectItem value="IMPRENTA">Imprenta autorizada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label>Umbral DNI Consumidor Final (L)</Label>
                  <Input value={thresholdStr} onChange={(e) => setThresholdStr(e.target.value)} />
                </div>
              </div>

              {emissionModality === "IMPRENTA" && (
                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Nombre de la imprenta</Label>
                    <Input value={printerName} onChange={(e) => setPrinterName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">RTN imprenta</Label>
                    <Input
                      className="font-mono"
                      value={printerRtn}
                      onChange={(e) => setPrinterRtn(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">N.º Certificado SAR</Label>
                    <Input
                      value={printerCertificate}
                      onChange={(e) => setPrinterCertificate(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">CAI Amarillo (%)</Label>
                  <Input
                    type="number"
                    min={2}
                    max={99}
                    value={caiWarnPercent}
                    onChange={(e) => setCaiWarnPercent(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">CAI Rojo (%)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={98}
                    value={caiCritPercent}
                    onChange={(e) => setCaiCritPercent(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">CAI Alerta (días)</Label>
                  <Input
                    type="number"
                    min={2}
                    max={365}
                    value={caiWarnDays}
                    onChange={(e) => setCaiWarnDays(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">CAI Crítico (días)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={364}
                    value={caiCritDays}
                    onChange={(e) => setCaiCritDays(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button disabled={saving} onClick={handleSaveGeneral} className="gap-1.5">
                  <Save className="h-4 w-4" />
                  {saving ? "Guardando..." : "Guardar parámetros generales"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: MAPA DE MÓDULOS Y PANELES */}
        <TabsContent value="modulos" className="space-y-4">
          {/* Perfiles rápidos y guardado */}
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(MODULE_PRESET_LABELS) as ModulePresetId[]).map((presetKey) => (
                  <Button
                    key={presetKey}
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => setModuleConfig(applyModulePreset(presetKey))}
                  >
                    {MODULE_PRESET_LABELS[presetKey].label}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs text-muted-foreground"
                  onClick={() => setModuleConfig(createDefaultModuleVisibilityConfig())}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Mostrar todo
                </Button>
              </div>

              <Button
                size="sm"
                disabled={saving || !hasModuleChanges}
                onClick={handleSaveModules}
                className="gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Aplicando..." : "Guardar mapa de módulos"}
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-3">
            {/* Mapa interactivo de bloques completos y paneles parciales */}
            <div className="grid gap-4 md:grid-cols-2 xl:col-span-2">
              {APP_MODULE_GROUPS.map((group) => {
                const groupVisible = isGroupVisible(moduleConfig, group.id);
                const visibleInGroup = group.modules.filter((m) =>
                  isModuleVisible(moduleConfig, m.id),
                ).length;

                return (
                  <Card
                    key={group.id}
                    className={
                      groupVisible
                        ? "border-primary/25 transition-all"
                        : "border-dashed bg-muted/25 opacity-75 transition-all"
                    }
                  >
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-sm">{group.label}</CardTitle>
                          <Badge
                            variant="outline"
                            className={
                              groupVisible
                                ? "border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                                : "border-slate-300 bg-slate-100 text-[10px] text-slate-600"
                            }
                          >
                            {visibleInGroup}/{group.modules.length}
                          </Badge>
                        </div>
                      </div>

                      {group.locked ? (
                        <Badge variant="secondary" className="gap-1 text-[10px]">
                          <Lock className="h-3 w-3" />
                          Fijo
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant={groupVisible ? "outline" : "default"}
                          className="h-7 gap-1 px-2.5 text-[11px]"
                          onClick={() =>
                            setModuleConfig((prev) =>
                              toggleGroupVisibility(prev, group.id, !groupVisible),
                            )
                          }
                        >
                          {groupVisible ? (
                            <>
                              <EyeOff className="h-3 w-3" />
                              Ocultar bloque
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3" />
                              Mostrar bloque
                            </>
                          )}
                        </Button>
                      )}
                    </CardHeader>

                    <CardContent className="space-y-2 pt-0">
                      {group.modules.map((mod) => {
                        const modVisible = isModuleVisible(moduleConfig, mod.id);
                        return (
                          <div key={mod.id} className="space-y-2">
                            <button
                              type="button"
                              disabled={mod.locked}
                              onClick={() =>
                                setModuleConfig((prev) =>
                                  toggleModuleVisibility(prev, mod.id, !modVisible),
                                )
                              }
                              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                                modVisible
                                  ? "border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50"
                                  : "border-dashed bg-muted/40 text-muted-foreground hover:bg-muted/70"
                              } ${mod.locked ? "cursor-default" : "cursor-pointer"}`}
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`flex h-4 w-4 items-center justify-center rounded-sm border ${
                                    modVisible
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-muted-foreground/40 bg-background"
                                  }`}
                                >
                                  {modVisible && <Check className="h-3 w-3" />}
                                </span>
                                <span className="font-medium">{mod.label}</span>
                              </div>

                              <span className="font-mono text-[10px] text-muted-foreground">
                                {mod.locked ? "Siempre visible" : mod.href}
                              </span>
                            </button>

                            {/* Subpaneles parciales (Panel principal) */}
                            {mod.sections && mod.sections.length > 0 && (
                              <div className="ml-4 space-y-1.5 border-l-2 border-muted pl-3">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Paneles parciales
                                </p>
                                {mod.sections.map((sec) => {
                                  const secVisible = isSectionVisible(moduleConfig, sec.id);
                                  return (
                                    <label
                                      key={sec.id}
                                      className={`flex items-center gap-2 rounded-md px-2 py-1 text-xs ${
                                        modVisible
                                          ? "cursor-pointer hover:bg-muted/50"
                                          : "opacity-50"
                                      }`}
                                    >
                                      <Checkbox
                                        disabled={!modVisible}
                                        checked={secVisible}
                                        onCheckedChange={(v) =>
                                          setModuleConfig((prev) =>
                                            toggleSectionVisibility(prev, sec.id, v === true),
                                          )
                                        }
                                      />
                                      <span
                                        className={
                                          secVisible ? "text-foreground" : "text-muted-foreground"
                                        }
                                      >
                                        {sec.label}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Vista previa en vivo del menú lateral */}
            <Card className="h-fit border-slate-800 bg-slate-950 text-slate-100">
              <CardHeader className="border-b border-slate-800 pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm text-white">Vista previa del menú</CardTitle>
                  <Badge className="bg-emerald-500/20 text-[10px] text-emerald-300 hover:bg-emerald-500/20">
                    {visibilitySummary.visibleModules} activos
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                {APP_MODULE_GROUPS.map((group) => {
                  const visibleItems = group.modules.filter((m) =>
                    isModuleVisible(moduleConfig, m.id),
                  );
                  if (visibleItems.length === 0) return null;
                  return (
                    <div key={group.id} className="space-y-1">
                      <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {group.label}
                      </p>
                      {visibleItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-md bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-200"
                        >
                          <span>{item.label}</span>
                          {item.sections && (
                            <span className="text-[10px] text-emerald-400">
                              {
                                item.sections.filter((s) => isSectionVisible(moduleConfig, s.id))
                                  .length
                              }
                              /{item.sections.length}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: PANEL DE USUARIOS */}
        <TabsContent value="usuarios" className="space-y-4">
          {/* Sesión activa + Preparación para enlace real */}
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{activeUser.name}</span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        ROLE_BADGE_STYLES[(activeUser.role as UserRole) || "CAJERO"]
                      }`}
                    >
                      {activeUser.role}
                    </Badge>
                    {activeProfile && (
                      <Badge variant="secondary" className="gap-1 text-[10px]">
                        <KeyRound className="h-3 w-3" />
                        {AUTH_PROVIDER_LABELS[activeProfile.authProvider]}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {activeUser.email}
                    {activeProfile?.jobTitle ? ` · ${activeProfile.jobTitle}` : ""}
                    {activeProfile?.externalAuthId
                      ? ` · UID: ${activeProfile.externalAuthId}`
                      : ""}
                  </p>
                </div>
              </div>

              <Button size="sm" className="gap-1.5" onClick={openCreateUser}>
                <UserPlus className="h-4 w-4" />
                Nuevo usuario
              </Button>
            </CardContent>
          </Card>

          {/* Directorio de usuarios */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <CardTitle className="text-base">Directorio de usuarios y accesos</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Buscar nombre, correo, cargo..."
                      className="h-8 w-56 pl-8 text-xs"
                    />
                  </div>
                  <Select
                    value={roleFilter}
                    onValueChange={(v) => setRoleFilter(v as "TODOS" | UserRole)}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los roles</SelectItem>
                      <SelectItem value="ADMINISTRADOR">Administrador</SelectItem>
                      <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                      <SelectItem value="CAJERO">Cajero</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={statusFilter}
                    onValueChange={(v) =>
                      setStatusFilter(v as "TODOS" | "ACTIVOS" | "INACTIVOS")
                    }
                  >
                    <SelectTrigger className="h-8 w-32 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos</SelectItem>
                      <SelectItem value="ACTIVOS">Activos</SelectItem>
                      <SelectItem value="INACTIVOS">Inactivos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Usuario</TableHead>
                      <TableHead>Cargo / Área</TableHead>
                      <TableHead>Rol</TableHead>
                      <TableHead>Enlace identidad</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.map((u) => {
                      const isCurrent = u.id === activeUser.id;
                      return (
                        <TableRow key={u.id} className={!u.isActive ? "opacity-60" : undefined}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium">{u.name}</span>
                              {isCurrent && (
                                <Badge className="bg-primary text-[10px]">Sesión actual</Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {u.email}
                              {u.phone ? ` · ${u.phone}` : ""}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium">{u.jobTitle ?? "—"}</p>
                            <p className="text-muted-foreground">{u.department ?? "General"}</p>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${ROLE_BADGE_STYLES[u.role]}`}
                            >
                              {USER_ROLE_META[u.role].label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p>{AUTH_PROVIDER_LABELS[u.authProvider]}</p>
                            {u.externalAuthId && (
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {u.externalAuthId}
                              </p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                u.isActive
                                  ? "border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                                  : "border-slate-300 bg-slate-100 text-[10px] text-slate-600"
                              }
                            >
                              {u.isActive ? "ACTIVO" : "INACTIVO"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              {u.isActive && !isCurrent && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    setActiveUserId(u.id);
                                    toast.info(`Sesión cambiada a ${u.name}.`);
                                  }}
                                >
                                  Usar
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => openEditUser(u)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Editar
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs text-muted-foreground"
                                onClick={() => handleToggleUserStatus(u)}
                              >
                                {u.isActive ? "Desactivar" : "Reactivar"}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          {/* Matriz de Roles */}
          <div className="grid gap-4 md:grid-cols-3">
            {(["ADMINISTRADOR", "SUPERVISOR", "CAJERO"] as UserRole[]).map((role) => (
              <Card key={role}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">{USER_ROLE_META[role].label}</CardTitle>
                    <Badge variant="outline" className={`text-[10px] ${ROLE_BADGE_STYLES[role]}`}>
                      {users.filter((u) => u.role === role && u.isActive).length} activo(s)
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {USER_ROLE_META[role].permissions.map((perm) => (
                      <li key={perm} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{perm}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Dialog Crear / Editar Usuario */}
      <Dialog open={userDialogOpen} onOpenChange={setUserDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Editar usuario" : "Nuevo usuario"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Nombre completo *</Label>
                <Input
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="Ej. María Fernanda López"
                />
              </div>
              <div className="space-y-1">
                <Label>Rol *</Label>
                <Select value={uRole} onValueChange={(v) => setURole(v as UserRole)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADMINISTRADOR">Administrador</SelectItem>
                    <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                    <SelectItem value="CAJERO">Cajero</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Correo electrónico *</Label>
                <Input
                  type="email"
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  placeholder="usuario@empresa.hn"
                />
              </div>
              <div className="space-y-1">
                <Label>Teléfono</Label>
                <Input
                  value={uPhone}
                  onChange={(e) => setUPhone(e.target.value)}
                  placeholder="9999-0000"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Cargo / puesto</Label>
                <Input
                  value={uJobTitle}
                  onChange={(e) => setUJobTitle(e.target.value)}
                  placeholder="Ej. Contador General"
                />
              </div>
              <div className="space-y-1">
                <Label>Departamento</Label>
                <Input
                  value={uDepartment}
                  onChange={(e) => setUDepartment(e.target.value)}
                  placeholder="Ej. Finanzas y Contabilidad"
                />
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Proveedor de identidad</Label>
                <Select
                  value={uAuthProvider}
                  onValueChange={(v) => setUAuthProvider(v as AuthProviderType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOCAL">Credenciales locales</SelectItem>
                    <SelectItem value="GOOGLE">Google Workspace / OAuth</SelectItem>
                    <SelectItem value="MICROSOFT">Microsoft Entra ID</SelectItem>
                    <SelectItem value="OIDC">SSO Corporativo (OIDC)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>ID externo / UID (opcional)</Label>
                <Input
                  className="font-mono text-xs"
                  value={uExternalAuthId}
                  onChange={(e) => setUExternalAuthId(e.target.value)}
                  placeholder="sub / auth_uid futuro"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Notas</Label>
              <Textarea
                rows={2}
                value={uNotes}
                onChange={(e) => setUNotes(e.target.value)}
                placeholder="Observaciones o sucursal asignada..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUserDialogOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={saving} onClick={handleSaveUser}>
              {saving ? "Guardando..." : editingUser ? "Guardar cambios" : "Crear usuario"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
