import { ColorModeToggle } from "@cared/ui/color-mode";
import { useT } from "@cared/ui/i18n";
import { LanguageToggle } from "@cared/ui/language-toggle";
import { CaredLogo } from "@cared/ui/logo";
import { Banner, Button, Input, Surface } from "@cloudflare/kumo";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { authClient, errorMessage, queryKeys, useSession } from "~/lib/clients.ts";

export const Route = createFileRoute("/auth/login")({ component: LoginPage });

function LoginPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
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
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-kumo-canvas px-4 py-12 text-base text-kumo-default">
      <div className="absolute top-4 right-4 flex items-center gap-1.5">
        <LanguageToggle />
        <ColorModeToggle />
      </div>
      <Link to="/home" className="mb-6 flex items-center gap-2.5 font-semibold text-kumo-strong">
        <CaredLogo size={28} />
        <span className="text-lg">Cared</span>
      </Link>

      <Surface className="w-full max-w-md rounded-xl px-6 py-5">
        <div className="grid gap-1">
          <h1 className="text-lg font-semibold">{t("auth.loginTitle")}</h1>
          <p className="text-base text-kumo-subtle">{t("auth.loginSubtitle")}</p>
        </div>

        {err && (
          <div className="mt-4">
            <Banner variant="error">{err}</Banner>
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="email">
              {t("auth.emailLabel")}
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPlaceholder")}
              className="w-full"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="password">
              {t("auth.passwordLabel")}
            </label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full"
              required
            />
          </div>
          <Button type="submit" variant="primary" className="w-full justify-center" loading={loading}>
            {t("auth.signInButton")}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-kumo-subtle">
          {t("auth.newToCared")}{" "}
          <Link to="/auth/signup" className="font-medium text-kumo-link hover:underline">
            {t("auth.createAccountLink")}
          </Link>
        </p>
      </Surface>
    </div>
  );
}
