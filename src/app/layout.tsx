import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { DemoUserProvider } from "@/components/layout/demo-user-context";
import { AppShell } from "@/components/layout/app-shell";
import { GuidedTourProvider } from "@/components/onboarding/guided-tour-provider";
import { prisma } from "@/infrastructure/db/prisma";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Aria — Facturación y POS SAR Honduras",
  description:
    "MVP demo de Facturación y Punto de Venta (POS) para MIPYMES de Honduras conforme al Acuerdo 481-2017 y preparado para el Acuerdo 739-2026.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [company, users] = await Promise.all([
    prisma.company.findFirst(),
    prisma.user.findMany({ where: { isActive: true }, orderBy: { role: "asc" } }),
  ]);

  const fallbackUsers =
    users.length > 0
      ? users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role }))
      : [{ id: "demo", name: "Usuario Demo", email: "demo@aria.hn", role: "ADMINISTRADOR" }];

  return (
    <html lang="es-HN">
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        <TooltipProvider>
          <DemoUserProvider users={fallbackUsers}>
            <GuidedTourProvider>
              <AppShell
                companyName={company?.tradeName ?? "Aria Demo"}
                companyRtn={company?.rtn ?? "08019026123456"}
                fiscalMode={company?.fiscalMode ?? "CAI_LOCAL"}
              >
                {children}
              </AppShell>
            </GuidedTourProvider>
          </DemoUserProvider>
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </body>
    </html>
  );
}
