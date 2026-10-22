import { auth, signIn } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Layers3 } from "lucide-react";

export default async function SignInPage() {
  const session = await auth();
  if (session?.user) redirect("/inbox");

  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
  const demoEnabled = process.env.DEMO_AUTH_ENABLED === "true";

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="panel w-full max-w-md p-8">
        <Link href="/" className="mb-8 flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-400/15 ring-1 ring-sky-400/30">
            <Layers3 className="h-4 w-4 text-sky-300" />
          </div>
          <span className="font-display text-xl font-semibold">Context</span>
        </Link>

        <h1 className="font-display text-2xl font-semibold text-white">
          Sign in
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Demo accounts use password <code className="text-sky-300">demo</code>.
        </p>

        {demoEnabled && (
          <form
            className="mt-6 space-y-3"
            action={async (formData) => {
              "use server";
              await signIn("credentials", {
                email: formData.get("email"),
                password: formData.get("password"),
                redirectTo: "/inbox",
              });
            }}
          >
            <label className="block text-xs font-medium text-zinc-400">
              Email
              <input
                name="email"
                type="email"
                required
                defaultValue="alex@context.local"
                className="mt-1 flex h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-100"
              />
            </label>
            <label className="block text-xs font-medium text-zinc-400">
              Password
              <input
                name="password"
                type="password"
                required
                defaultValue="demo"
                className="mt-1 flex h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-zinc-100"
              />
            </label>
            <button
              type="submit"
              className="flex h-10 w-full items-center justify-center rounded-lg bg-sky-500 text-sm font-semibold text-white hover:bg-sky-400"
            >
              Continue with demo
            </button>
          </form>
        )}

        {googleEnabled && (
          <form
            className="mt-3"
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/inbox" });
            }}
          >
            <button
              type="submit"
              className="flex h-10 w-full items-center justify-center rounded-lg border border-white/15 bg-white/5 text-sm font-medium text-zinc-100 hover:bg-white/10"
            >
              Continue with Google
            </button>
          </form>
        )}

        <p className="mt-6 text-xs leading-relaxed text-zinc-500">
          Try{" "}
          <code className="text-zinc-300">alex@context.local</code>,{" "}
          <code className="text-zinc-300">jordan@context.local</code>, or{" "}
          <code className="text-zinc-300">sam@context.local</code>.
        </p>
      </div>
    </main>
  );
}
