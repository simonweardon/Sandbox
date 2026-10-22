import { requireTeam } from "@/lib/session";
import { prisma } from "@/lib/db";
import { AgentChat } from "@/components/agent-chat";

export default async function AgentPage() {
  const { session, team } = await requireTeam();

  const latest = await prisma.agentConversation.findFirst({
    where: { teamId: team.id, userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        where: { role: { in: ["USER", "ASSISTANT"] } },
        orderBy: { createdAt: "asc" },
        take: 40,
      },
    },
  });

  return (
    <AgentChat
      conversationId={latest?.id}
      initialMessages={
        latest?.messages.map((m) => ({
          role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
          content: m.content,
        })) ?? []
      }
    />
  );
}
