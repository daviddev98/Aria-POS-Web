import { buildElectronicDraftForInvoiceUseCase } from "@/application/use-cases/reports";
import { Electronic739View } from "@/components/reports/electronic-739-view";
import { prisma } from "@/infrastructure/db/prisma";

export const dynamic = "force-dynamic";

export default async function Acuerdo739Page() {
  const [company, invoices] = await Promise.all([
    prisma.company.findFirst(),
    prisma.invoice.findMany({
      orderBy: { issuedAt: "desc" },
      take: 15,
      select: {
        id: true,
        documentNumber: true,
        customerNameSnapshot: true,
        issueDateHonduras: true,
        totalCents: true,
      },
    }),
  ]);

  const initialDraft = invoices[0]
    ? await buildElectronicDraftForInvoiceUseCase(invoices[0].id)
    : null;

  return (
    <Electronic739View
      fiscalMode={company?.fiscalMode ?? "CAI_LOCAL"}
      invoices={invoices}
      initialInvoiceId={invoices[0]?.id ?? ""}
      initialDraftJson={initialDraft ? JSON.stringify(initialDraft, null, 2) : ""}
    />
  );
}
