import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Context…");

  // Clean demo data (keep auth tables untouched if re-seeding carefully)
  await prisma.relevanceFeedback.deleteMany();
  await prisma.draftReply.deleteMany();
  await prisma.agentMessage.deleteMany();
  await prisma.agentConversation.deleteMany();
  await prisma.threadMessage.deleteMany();
  await prisma.request.deleteMany();
  await prisma.messageThread.deleteMany();
  await prisma.teamMemberContext.deleteMany();
  await prisma.integrationConfig.deleteMany();
  await prisma.project.deleteMany();
  await prisma.teamMember.deleteMany();

  const alex = await prisma.user.upsert({
    where: { email: "alex@context.local" },
    update: { name: "Alex Rivera" },
    create: {
      email: "alex@context.local",
      name: "Alex Rivera",
      role: "ADMIN",
      image: null,
    },
  });

  const jordan = await prisma.user.upsert({
    where: { email: "jordan@context.local" },
    update: { name: "Jordan Lee" },
    create: {
      email: "jordan@context.local",
      name: "Jordan Lee",
      role: "MEMBER",
    },
  });

  const sam = await prisma.user.upsert({
    where: { email: "sam@context.local" },
    update: { name: "Sam Okonkwo" },
    create: {
      email: "sam@context.local",
      name: "Sam Okonkwo",
      role: "MEMBER",
    },
  });

  const team = await prisma.team.upsert({
    where: { slug: "surface" },
    update: {
      name: "Surface Labs",
      description: "Product & platform team using Context instead of shared inboxes",
    },
    create: {
      name: "Surface Labs",
      slug: "surface",
      description: "Product & platform team using Context instead of shared inboxes",
      allowedDomains: [],
    },
  });

  for (const [user, role, title] of [
    [alex, "OWNER", "Head of Product"],
    [jordan, "MEMBER", "Staff Engineer"],
    [sam, "MEMBER", "Partnerships"],
  ] as const) {
    await prisma.teamMember.upsert({
      where: { teamId_userId: { teamId: team.id, userId: user.id } },
      update: { role, title },
      create: { teamId: team.id, userId: user.id, role, title },
    });
  }

  const fundraise = await prisma.project.create({
    data: {
      teamId: team.id,
      name: "Q4 Fundraise",
      description: "Series A materials, investor updates, diligence",
      keywords: ["fundraise", "investor", "diligence", "series", "deck"],
      color: "#A78BFA",
    },
  });

  const atlas = await prisma.project.create({
    data: {
      teamId: team.id,
      name: "Surface Atlas",
      description: "Customer-facing knowledge graph & API",
      keywords: ["atlas", "api", "integration", "graph", "sdk"],
      color: "#34D399",
      externalSource: "linear",
      externalId: "SUR-120",
    },
  });

  const infra = await prisma.project.create({
    data: {
      teamId: team.id,
      name: "Platform Reliability",
      description: "Uptime, incident response, security reviews",
      keywords: ["reliability", "incident", "security", "uptime", "slo"],
      color: "#FBBF24",
    },
  });

  await prisma.teamMemberContext.createMany({
    data: [
      {
        teamId: team.id,
        userId: alex.id,
        currentFocus:
          "Closing Q4 fundraise narrative; reviewing Atlas API partnership proposals",
        activeProjects: ["Q4 Fundraise", "Surface Atlas"],
        keywords: [
          "fundraise",
          "investor",
          "atlas",
          "partnership",
          "roadmap",
        ],
        capacity: 0.45,
        calendarEvents: [
          {
            title: "Investor diligence — Acme Ventures",
            source: "google-calendar",
          },
          { title: "Focus: fundraise deck", source: "google-calendar" },
        ],
      },
      {
        teamId: team.id,
        userId: jordan.id,
        currentFocus:
          "Shipping Atlas public API v1; integrating webhook auth for partners",
        activeProjects: ["Surface Atlas", "Platform Reliability"],
        keywords: [
          "atlas",
          "api",
          "webhooks",
          "integration",
          "typescript",
          "auth",
        ],
        capacity: 0.55,
        issues: [
          {
            title: "SUR-120 Atlas API rate limits",
            source: "linear",
          },
        ],
      },
      {
        teamId: team.id,
        userId: sam.id,
        currentFocus:
          "Partner pipeline for Atlas; evaluating conference speaking requests",
        activeProjects: ["Surface Atlas"],
        keywords: ["partnership", "atlas", "customer", "demo", "conference"],
        capacity: 0.7,
      },
    ],
  });

  await prisma.integrationConfig.createMany({
    data: [
      {
        teamId: team.id,
        provider: "manual",
        enabled: true,
        config: {},
      },
      {
        teamId: team.id,
        provider: "google-calendar",
        enabled: true,
        config: {
          demoEvents: [
            {
              userEmail: "alex@context.local",
              title: "Investor diligence — Acme Ventures",
              keywords: ["fundraise", "investor", "diligence"],
            },
            {
              userEmail: "jordan@context.local",
              title: "Atlas API design review",
              keywords: ["atlas", "api"],
            },
          ],
        },
      },
      {
        teamId: team.id,
        provider: "linear",
        enabled: true,
        config: {
          demoIssues: [
            {
              title: "SUR-120 Atlas API rate limits",
              summary: "Implement partner rate limiting on public API",
              keywords: ["atlas", "api", "rate-limit"],
              projectHints: ["Surface Atlas"],
              assigneeEmail: "jordan@context.local",
            },
            {
              title: "SUR-88 Security questionnaire automation",
              keywords: ["security", "diligence"],
              projectHints: ["Q4 Fundraise", "Platform Reliability"],
              assigneeEmail: "alex@context.local",
            },
          ],
        },
      },
    ],
  });

  // Sample requests — scoring applied by seed via dynamic import after create
  const samples = [
    {
      submitterName: "Priya Shah",
      submitterEmail: "priya@acme.example",
      submitterCompany: "Acme Corp",
      subject: "API integration for Surface Atlas",
      body: "Hi — we’re evaluating Surface Atlas for our knowledge graph. We need webhook auth docs and rate-limit guidance for a production integration next month. Who owns the Atlas API?",
    },
    {
      submitterName: "Marcus Chen",
      submitterEmail: "mchen@northwind.vc",
      submitterCompany: "Northwind Ventures",
      subject: "Diligence request — security & roadmap",
      body: "Following up on Q4 fundraise conversations. Can you share your security questionnaire answers and a brief product roadmap for the next two quarters?",
    },
    {
      submitterName: " Lena Ortiz",
      submitterEmail: "lena@conf.example",
      submitterCompany: "DevRel Summit",
      subject: "Speaking invitation — DevRel Summit",
      body: "Would someone from your partnerships or product team speak about AI-native inboxes at our summit in March? Happy to flex on topic.",
    },
    {
      submitterName: "Cold Outreach Bot",
      submitterEmail: "rep@spammy.example",
      submitterCompany: "LeadGen Pro",
      subject: "Boost your SEO 10x!!!",
      body: "We help startups dominate Google search. Book a demo of our SEO package today — limited time offer!",
    },
    {
      submitterName: "Riley Quinn",
      submitterEmail: "riley@partner.example",
      submitterCompany: "GraphWorks",
      subject: "Partnership — Atlas SDK embed",
      body: "We build embedded graph UIs and want to partner on an official Surface Atlas SDK. Can we schedule a technical intro with your Atlas owners?",
    },
  ];

  for (const sample of samples) {
    await prisma.request.create({
      data: {
        teamId: team.id,
        ...sample,
        status: "NEW",
      },
    });
  }

  // Score all NEW requests
  const { scoreRequest } = await import("../src/lib/ai/scoring");
  const unscored = await prisma.request.findMany({
    where: { teamId: team.id, status: "NEW" },
  });
  for (const r of unscored) {
    await scoreRequest(r.id);
  }

  console.log(`
Seed complete.
  Team:     Surface Labs  (slug: surface)
  Intake:   /intake/surface
  Demo login (password: demo):
    alex@context.local   — Head of Product
    jordan@context.local — Staff Engineer
    sam@context.local    — Partnerships
  Projects: ${fundraise.name}, ${atlas.name}, ${infra.name}
`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
