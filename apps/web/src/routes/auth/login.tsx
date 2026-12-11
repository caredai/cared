import { Banner, Button, Input, Surface } from "@cloudflare/kumo";
import { CloudIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { authClient, errorMessage, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/auth/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await authClient.signIn({ email: email.trim(), password });
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
      void navigate({ to: "/" });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-kumo-base px-4 py-12">
      <Link to="/home" className="mb-6 flex items-center gap-2 font-semibold tracking-tight">
        <span className="flex size-8 items-center justify-center rounded-md bg-orange-500 text-white">
          <CloudIcon size={18} weight="fill" />
        </span>
        <span className="text-lg">Cared</span>
      </Link>

      <Surface className="w-full max-w-md rounded-xl border border-kumo-line p-6">
        <h1 className="text-lg font-semibold">Sign in to your account</h1>
        <p className="mt-1 text-sm text-kumo-subtle">Access your standalone accounts, organizations, and API tokens.</p>

        {err && (
          <div className="mt-4">
            <Banner variant="error">{err}</Banner>
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="email">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="password">
              Password
            </label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            Sign in
          </Button>
        </form>

        <div className="mt-4 border-t border-kumo-line pt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => {
              setEmail("demo@cared.dev");
              setPassword("password123");
            }}
          >
            Fill local demo credentials (demo@cared.dev)
          </Button>
        </div>

        <p className="mt-5 text-center text-xs text-kumo-subtle">
          New to Cared?{" "}
          <Link to="/auth/signup" className="font-medium text-orange-600 hover:underline dark:text-orange-400">
            Create an account
          </Link>
        </p>
      </Surface>
    </div>
  );
}
