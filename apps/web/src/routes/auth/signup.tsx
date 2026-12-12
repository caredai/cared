import { ColorModeToggle } from "@cared/ui/color-mode";
import { Banner, Button, Input, Surface } from "@cloudflare/kumo";
import { CloudIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { authClient, errorMessage, queryKeys, useSession } from "~/lib/clients.ts";

export const Route = createFileRoute("/auth/signup")({ component: SignUpPage });

function SignUpPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (session?.authenticated) {
      void navigate({ to: "/", replace: true });
    }
  }, [session?.authenticated, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      await authClient.signUp({ name: name.trim(), email: email.trim(), password });
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
      void navigate({ to: "/" });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-kumo-canvas px-4 py-12 text-base text-kumo-default">
      <div className="absolute top-4 right-4">
        <ColorModeToggle />
      </div>
      <Link to="/home" className="mb-6 flex items-center gap-2 font-semibold">
        <span className="flex size-8 items-center justify-center rounded-md bg-kumo-brand text-kumo-inverse">
          <CloudIcon size={18} weight="fill" />
        </span>
        <span className="text-lg">Cared</span>
      </Link>

      <Surface className="w-full max-w-md rounded-xl px-6 py-5">
        <div className="grid gap-1">
          <h1 className="text-lg font-semibold">Create your Cared account</h1>
          <p className="text-base text-kumo-subtle">
            Signing up creates your user identity and your first standalone Free account.
          </p>
        </div>

        {err && (
          <div className="mt-4">
            <Banner variant="error">{err}</Banner>
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="name">
              Full name
            </label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ada Lovelace"
              className="w-full"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="email">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ada@example.com"
              className="w-full"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="password">
              Password (at least 8 characters)
            </label>
            <Input
              id="password"
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full"
              required
            />
          </div>
          <Button type="submit" variant="primary" className="w-full justify-center" loading={loading}>
            Create account
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-kumo-subtle">
          Already have an account?{" "}
          <Link to="/auth/login" className="font-medium text-kumo-link hover:underline">
            Sign in
          </Link>
        </p>
      </Surface>
    </div>
  );
}
