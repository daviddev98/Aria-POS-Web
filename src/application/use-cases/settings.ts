import { z } from "zod";
import { Clock, SystemClock } from "@/application/ports/clock";
import {
  createUserSchema,
  toggleUserActiveSchema,
  updateGeneralSettingsSchema,
  updateModuleVisibilitySchema,
  updateUserSchema,
} from "@/application/dto/schemas";
import { DomainError } from "@/domain/sar/errors";
import { parseRtn } from "@/domain/sar/rtn";
import {
  AppGroupId,
  AppModuleId,
  DashboardSectionId,
  normalizeModuleVisibilityConfig,
  serializeModuleVisibilityConfig,
} from "@/domain/settings/module-visibility";
import { appendAuditEntry } from "@/infrastructure/audit/prisma-audit-log";
import { prisma } from "@/infrastructure/db/prisma";

export async function updateGeneralSettingsUseCase(
  rawInput: z.infer<typeof updateGeneralSettingsSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateGeneralSettingsSchema.parse(rawInput);
  const normalizedRtn = parseRtn(input.rtn, "rtn");

  if (input.caiCritPercent >= input.caiWarnPercent) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El umbral rojo (%) de CAI debe ser menor que el umbral amarillo (%).",
      { field: "caiCritPercent" },
    );
  }
  if (input.caiCritDays >= input.caiWarnDays) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Los días críticos de CAI deben ser menores que los días de alerta.",
      { field: "caiCritDays" },
    );
  }

  let normalizedPrinterRtn: string | null = null;
  if (input.emissionModality === "IMPRENTA" && input.printerRtn && input.printerRtn.trim()) {
    normalizedPrinterRtn = parseRtn(input.printerRtn, "printerRtn");
  }

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findFirstOrThrow();
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.company.update({
      where: { id: company.id },
      data: {
        rtn: normalizedRtn,
        legalName: input.legalName,
        tradeName: input.tradeName,
        headquartersAddress: input.headquartersAddress,
        phone: input.phone,
        email: input.email,
        fiscalMode: input.fiscalMode,
        emissionModality: input.emissionModality,
        printerName: input.emissionModality === "IMPRENTA" ? (input.printerName ?? null) : null,
        printerRtn: normalizedPrinterRtn,
        printerCertificate:
          input.emissionModality === "IMPRENTA" ? (input.printerCertificate ?? null) : null,
        consumerFinalThresholdCents: input.consumerFinalThresholdCents,
        caiWarnPercent: input.caiWarnPercent,
        caiCritPercent: input.caiCritPercent,
        caiWarnDays: input.caiWarnDays,
        caiCritDays: input.caiCritDays,
        socialCapitalCents: input.socialCapitalCents,
        priorLegalReserveCents: input.priorLegalReserveCents,
        openingCashCents: input.openingCashCents,
        applySolidarityContribution: input.applySolidarityContribution,
        showQuickPosButton: input.showQuickPosButton,
        enableGuidedTours: input.enableGuidedTours,
        isDemoMode: input.isDemoMode,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "GENERAL_SETTINGS_UPDATED",
      entityType: "Company",
      entityId: updated.id,
      payload: {
        rtn: updated.rtn,
        legalName: updated.legalName,
        tradeName: updated.tradeName,
        fiscalMode: updated.fiscalMode,
        emissionModality: updated.emissionModality,
        showQuickPosButton: updated.showQuickPosButton,
        enableGuidedTours: updated.enableGuidedTours,
        isDemoMode: updated.isDemoMode,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function updateModuleVisibilityUseCase(
  rawInput: z.infer<typeof updateModuleVisibilitySchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateModuleVisibilitySchema.parse(rawInput);

  const normalized = normalizeModuleVisibilityConfig({
    hiddenGroups: input.hiddenGroups as AppGroupId[],
    hiddenModules: input.hiddenModules as AppModuleId[],
    hiddenSections: input.hiddenSections as DashboardSectionId[],
  });
  const serialized = serializeModuleVisibilityConfig(normalized);

  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findFirstOrThrow();
    const actor = await tx.user.findUnique({ where: { id: input.userId } });
    const now = clock.now();

    const updated = await tx.company.update({
      where: { id: company.id },
      data: { moduleConfigJson: serialized },
    });

    await appendAuditEntry(tx, {
      eventType: "MODULE_VISIBILITY_UPDATED",
      entityType: "Company",
      entityId: updated.id,
      payload: normalized,
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return { company: updated, config: normalized };
  });
}

export async function createUserUseCase(
  rawInput: z.infer<typeof createUserSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = createUserSchema.parse(rawInput);
  const normalizedEmail = input.email.toLowerCase();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new DomainError(
        "USER_EMAIL_ALREADY_EXISTS",
        `Ya existe un usuario registrado con el correo "${normalizedEmail}".`,
        { field: "email" },
      );
    }

    const actor = await tx.user.findUnique({ where: { id: input.actorUserId } });
    const now = clock.now();

    const created = await tx.user.create({
      data: {
        name: input.name,
        email: normalizedEmail,
        role: input.role,
        phone: input.phone || null,
        jobTitle: input.jobTitle || null,
        department: input.department || null,
        authProvider: input.authProvider,
        externalAuthId: input.externalAuthId || null,
        notes: input.notes || null,
        isActive: true,
        createdAt: now,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      payload: {
        name: created.name,
        email: created.email,
        role: created.role,
        authProvider: created.authProvider,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return created;
  });
}

export async function updateUserUseCase(
  rawInput: z.infer<typeof updateUserSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = updateUserSchema.parse(rawInput);
  const normalizedEmail = input.email.toLowerCase();

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: input.targetUserId } });
    if (!target) {
      throw new DomainError("USER_NOT_FOUND", "Usuario no encontrado.");
    }

    if (target.email !== normalizedEmail) {
      const collision = await tx.user.findUnique({ where: { email: normalizedEmail } });
      if (collision) {
        throw new DomainError(
          "USER_EMAIL_ALREADY_EXISTS",
          `El correo "${normalizedEmail}" ya pertenece a otro usuario.`,
          { field: "email" },
        );
      }
    }

    if (target.role === "ADMINISTRADOR" && target.isActive && input.role !== "ADMINISTRADOR") {
      const activeAdmins = await tx.user.count({
        where: { role: "ADMINISTRADOR", isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new DomainError(
          "LAST_ACTIVE_ADMIN_REQUIRED",
          "Debe mantenerse al menos un usuario con rol ADMINISTRADOR activo.",
          { field: "role" },
        );
      }
    }

    const actor = await tx.user.findUnique({ where: { id: input.actorUserId } });
    const now = clock.now();

    const updated = await tx.user.update({
      where: { id: target.id },
      data: {
        name: input.name,
        email: normalizedEmail,
        role: input.role,
        phone: input.phone || null,
        jobTitle: input.jobTitle || null,
        department: input.department || null,
        authProvider: input.authProvider,
        externalAuthId: input.externalAuthId || null,
        notes: input.notes || null,
      },
    });

    await appendAuditEntry(tx, {
      eventType: "USER_UPDATED",
      entityType: "User",
      entityId: updated.id,
      payload: {
        name: updated.name,
        email: updated.email,
        role: updated.role,
        authProvider: updated.authProvider,
        externalAuthId: updated.externalAuthId,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}

export async function toggleUserActiveUseCase(
  rawInput: z.infer<typeof toggleUserActiveSchema>,
  clock: Clock = new SystemClock(),
) {
  const input = toggleUserActiveSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: input.targetUserId } });
    if (!target) {
      throw new DomainError("USER_NOT_FOUND", "Usuario no encontrado.");
    }

    if (!input.isActive && target.role === "ADMINISTRADOR" && target.isActive) {
      const activeAdmins = await tx.user.count({
        where: { role: "ADMINISTRADOR", isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new DomainError(
          "LAST_ACTIVE_ADMIN_REQUIRED",
          "No puede desactivar el último administrador activo del sistema.",
        );
      }
    }

    const actor = await tx.user.findUnique({ where: { id: input.actorUserId } });
    const now = clock.now();

    const updated = await tx.user.update({
      where: { id: target.id },
      data: { isActive: input.isActive },
    });

    await appendAuditEntry(tx, {
      eventType: "USER_STATUS_TOGGLED",
      entityType: "User",
      entityId: updated.id,
      payload: {
        email: updated.email,
        isActive: updated.isActive,
      },
      createdAt: now,
      actorUserId: actor?.id ?? null,
      actorName: actor?.name ?? null,
    });

    return updated;
  });
}
