import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { scoreRequest } from "@/lib/ai/scoring";

const IntakeSchema = z.object({
  submitterName: z.string().min(1).max(120),
  submitterEmail: z.string().email().optional().or(z.literal("")),
  submitterCompany: z.string().max(160).optional(),
  subject: z.string().min(3).max(200),
  body: z.string().min(10).max(10000),
});

/**
 * Public intake — no email address for the team is exposed.
 * Optional domain allow-list via Team.allowedDomains.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const team = await prisma.team.findUnique({ where: { slug } });
  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  const json = await req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  if (team.allowedDomains.length > 0 && data.submitterEmail) {
    const domain = data.submitterEmail.split("@")[1]?.toLowerCase();
    const allowed = team.allowedDomains.map((d) => d.toLowerCase());
    if (!domain || !allowed.includes(domain)) {
      return NextResponse.json(
        {
          error: `Email domain not allowed. Use one of: ${team.allowedDomains.join(", ")}`,
        },
        { status: 403 },
      );
    }
  }

  const request = await prisma.request.create({
    data: {
      teamId: team.id,
      submitterName: data.submitterName,
      submitterEmail: data.submitterEmail || null,
      submitterCompany: data.submitterCompany || null,
      subject: data.subject,
      body: data.body,
      status: "NEW",
    },
  });

  // Score + route asynchronously-ish (await for MVP reliability)
  const score = await scoreRequest(request.id);

  return NextResponse.json({
    ok: true,
    requestId: request.id,
    message:
      "Request received. The team will review it through Context — no shared inbox required.",
    // Do not leak internal routing details to externals beyond acknowledgement
    received: true,
    band: score.relevanceBand,
  });
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const team = await prisma.team.findUnique({
    where: { slug },
    select: {
      name: true,
      slug: true,
      description: true,
      allowedDomains: true,
    },
  });
  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }
  return NextResponse.json(team);
}
