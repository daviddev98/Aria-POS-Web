import { Prisma } from "@prisma/client";
import { CaiAllocatorPort } from "@/application/ports/fiscal-emitter";
import { CaiAuthorizationState } from "@/domain/sar/cai-authorization";
import { DomainError } from "@/domain/sar/errors";

/**
 * Implementación transaccional de CaiAllocatorPort usando Prisma/SQLite.
 * Garantiza asignación atómica del correlativo dentro de la transacción de emisión.
 */
export class PrismaCaiAllocator implements CaiAllocatorPort {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async findActiveAuthorization(
    emissionPointId: string,
    documentTypeCode: string,
  ): Promise<CaiAuthorizationState | null> {
    const auth = await this.tx.caiAuthorization.findFirst({
      where: {
        emissionPointId,
        documentTypeCode,
        isActive: true,
      },
      include: {
        emissionPoint: {
          include: {
            establishment: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!auth) {
      return null;
    }

    return {
      id: auth.id,
      cai: auth.cai,
      establishment: auth.emissionPoint.establishment.code,
      emissionPoint: auth.emissionPoint.code,
      documentTypeCode: auth.documentTypeCode,
      rangeStart: auth.rangeStart,
      rangeEnd: auth.rangeEnd,
      nextCorrelative: auth.nextCorrelative,
      expirationDate: auth.expirationDate,
      isActive: auth.isActive,
    };
  }

  async allocateNextCorrelative(
    authorizationId: string,
    expectedNextCorrelative: number,
  ): Promise<{ allocatedCorrelative: number; updatedAuth: CaiAuthorizationState }> {
    const updatedCount = await this.tx.caiAuthorization.updateMany({
      where: {
        id: authorizationId,
        nextCorrelative: expectedNextCorrelative,
        isActive: true,
      },
      data: {
        nextCorrelative: expectedNextCorrelative + 1,
      },
    });

    if (updatedCount.count !== 1) {
      throw new DomainError(
        "CAI_CORRELATIVE_OUT_OF_RANGE",
        "Conflicto al asignar el correlativo CAI. Intente emitir nuevamente.",
      );
    }

    const fresh = await this.tx.caiAuthorization.findUniqueOrThrow({
      where: { id: authorizationId },
      include: {
        emissionPoint: {
          include: { establishment: true },
        },
      },
    });

    return {
      allocatedCorrelative: expectedNextCorrelative,
      updatedAuth: {
        id: fresh.id,
        cai: fresh.cai,
        establishment: fresh.emissionPoint.establishment.code,
        emissionPoint: fresh.emissionPoint.code,
        documentTypeCode: fresh.documentTypeCode,
        rangeStart: fresh.rangeStart,
        rangeEnd: fresh.rangeEnd,
        nextCorrelative: fresh.nextCorrelative,
        expirationDate: fresh.expirationDate,
        isActive: fresh.isActive,
      },
    };
  }
}
