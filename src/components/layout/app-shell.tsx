"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpenCheck,
  Building2,
  CreditCard,
  FileCode2,
  FileText,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  RotateCcw,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  UserCircle2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useGuidedTour } from "@/components/onboarding/guided-tour-provider";
import { cn } from "@/lib/utils";
import { useDemoUser } from "./demo-user-context";

interface NavGroup {
  label: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Operación diaria",
    items: [
      { href: "/", label: "Panel principal", icon: LayoutDashboard },
      { href: "/pos", label: "Punto de Venta (POS)", icon: ShoppingCart },
      { href: "/facturas", label: "Facturas y Notas", icon: FileText },
      { href: "/caja", label: "Caja y Turnos", icon: Wallet },
    ],
  },
  {
    label: "Gestión comercial",
    items: [
      { href: "/cuentas-por-cobrar", label: "Cuentas por Cobrar", icon: Landmark },
      { href: "/cuentas-por-pagar", label: "Cuentas por Pagar", icon: CreditCard },
      { href: "/inventario", label: "Inventario", icon: Package },
      { href: "/compras", label: "Compras y DMC", icon: ReceiptText },
    ],
  },
  {
    label: "Contabilidad",
    items: [
      { href: "/activos-fijos", label: "Activo Fijo", icon: Building2 },
      { href: "/estados-financieros", label: "Estados Financieros", icon: Scale },
    ],
  },
  {
    label: "Cumplimiento SAR",
    items: [
      { href: "/cai", label: "Semáforo CAI", icon: ShieldCheck },
      { href: "/reportes", label: "Reportes e ISV", icon: BarChart3 },
      { href: "/auditoria", label: "Bitácora de Auditoría", icon: BookOpenCheck },
      { href: "/acuerdo-739-2026", label: "Preparación 739-2026", icon: FileCode2 },
    ],
  },
];

function SidebarContent({
  companyName,
  companyRtn,
  fiscalMode,
  onNavigate,
}: {
  companyName: string;
  companyRtn: string;
  fiscalMode: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 border-b border-sidebar-border px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
          <Store className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-white">Aria</span>
            <Badge className="bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/20 text-[10px] px-1.5 py-0">
              SAR HN
            </Badge>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.label}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-sidebar-primary text-white shadow-xs"
                      : "text-slate-300 hover:bg-sidebar-accent hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-4 text-xs text-slate-400">
        <p className="truncate font-medium text-slate-200">{companyName}</p>
        <p className="font-mono text-[11px]">RTN: {companyRtn}</p>
        <div className="mt-2 flex items-center justify-between">
          <span>Modo activo:</span>
          <Badge variant="outline" className="border-slate-600 text-[10px] text-slate-200">
            {fiscalMode === "SAR_ELECTRONIC_739_2026" ? "Electrónica 739" : "CAI Local"}
          </Badge>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  companyName,
  companyRtn,
  fiscalMode,
  children,
}: {
  companyName: string;
  companyRtn: string;
  fiscalMode: string;
  children: React.ReactNode;
}) {
  const { users, activeUser, setActiveUserId } = useDemoUser();
  const { currentTour, startCurrentPageTour, resetAllTours } = useGuidedTour();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar escritorio */}
      <aside
        data-tour="sidebar-nav"
        className="no-print hidden w-64 shrink-0 border-r border-sidebar-border lg:block"
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent
            companyName={companyName}
            companyRtn={companyRtn}
            fiscalMode={fiscalMode}
          />
        </div>
      </aside>

      {/* Contenido principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden" aria-label="Abrir menú">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0">
                <SheetHeader className="sr-only">
                  <SheetTitle>Navegación de Aria</SheetTitle>
                </SheetHeader>
                <SidebarContent
                  companyName={companyName}
                  companyRtn={companyRtn}
                  fiscalMode={fiscalMode}
                  onNavigate={() => setMobileOpen(false)}
                />
              </SheetContent>
            </Sheet>
          </div>

          <div className="flex items-center gap-2.5" data-tour="header-user">
            {currentTour && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    aria-label="Guía interactiva de esta página"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-primary" />
                    <span className="hidden md:inline">Guía</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={startCurrentPageTour} className="gap-2 text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Ver guía de esta página
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      resetAllTours();
                      toast.info("Guías reiniciadas para todas las pantallas.");
                    }}
                    className="gap-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
                    Reiniciar todas las guías
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <div className="flex items-center gap-2">
              <UserCircle2 className="hidden h-4 w-4 text-muted-foreground sm:block" />
              <Select value={activeUser.id} onValueChange={setActiveUserId}>
                <SelectTrigger className="h-8 w-[205px] text-xs" aria-label="Usuario demo activo">
                  <SelectValue placeholder="Usuario demo" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id} className="text-xs">
                      {u.name} · {u.role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button asChild size="sm" className="gap-1.5">
              <Link href="/pos">
                <ShoppingCart className="h-4 w-4" />
                <span className="hidden sm:inline">Abrir POS</span>
              </Link>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
