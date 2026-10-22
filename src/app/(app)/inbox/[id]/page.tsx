import { notFound } from "next/navigation";
import { requireTeam } from "@/lib/session";
import { prisma } from "@/lib/db";
import { RequestDetail } from "@/components/request-detail";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default async function RequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { team } = await requireTeam();
  const { id } = await params;

  const request = await prisma.request.findFirst({
    where: { id, teamId: team.id },
    include: {
      project: { select: { name: true, color: true } },
      assignedUser: { select: { name: true, email: true } },
      thread: {
        include: {
          messages: { orderBy: { createdAt: "asc" } },
        },
      },
      drafts: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!request) notFound();

  return (
    <div>
      <div className="border-b border-white/5 px-4 py-3 sm:px-6">
        <Link
          href="/inbox"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to inbox
        </Link>
      </div>
      <RequestDetail
        request={{
          ...request,
          createdAt: request.createdAt.toISOString(),
          thread: request.thread
            ? {
                summary: request.thread.summary,
                messages: request.thread.messages.map((m) => ({
                  ...m,
                  createdAt: m.createdAt.toISOString(),
                })),
              }
            : null,
          drafts: request.drafts.map((d) => ({
            ...d,
            createdAt: d.createdAt.toISOString(),
          })),
        }}
      />
    </div>
  );
}
