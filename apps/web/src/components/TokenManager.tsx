import type { ApiToken } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, ClipboardText, Empty, Input, Surface } from "@cloudflare/kumo";
import { KeyIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { errorMessage, formatTimestamp, PERMISSION_SCOPES } from "~/lib/clients.ts";

interface TokenManagerProps {
  heading: string;
  subtitle: string;
  defaultResourceScope: string;
  tokens: ApiToken[];
  isLoading: boolean;
  onCreate: (input: {
    name: string;
    resourceScope: string;
    permissionScopes: string[];
    expireDays: number;
  }) => Promise<{ secret: string }>;
  onRevoke: (tokenId: string) => Promise<void>;
}

export function TokenManager({
  heading,
  subtitle,
  defaultResourceScope,
  tokens,
  isLoading,
  onCreate,
  onRevoke,
}: TokenManagerProps) {
  const [name, setName] = useState("");
  const [resourceScope, setResourceScope] = useState(defaultResourceScope);
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["accounts:read", "members:read", "audit:read"]);
  const [expireDays, setExpireDays] = useState("90");
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedScopes.length === 0) {
      setErr("Provide a token name and select at least one permission scope.");
      return;
    }
    setErr(null);
    setSubmitting(true);
    try {
      const res = await onCreate({
        name: name.trim(),
        resourceScope: resourceScope.trim() || defaultResourceScope,
        permissionScopes: selectedScopes,
        expireDays: Number.parseInt(expireDays, 10) || 0,
      });
      setCreatedSecret(res.secret);
      setName("");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {createdSecret && (
        <Banner variant="alert">
          <div className="space-y-2">
            <div className="font-medium">Token created — copy this secret now. It will not be shown again.</div>
            <ClipboardText text={createdSecret} />
          </div>
        </Banner>
      )}

      {err && <Banner variant="error">{err}</Banner>}

      <Surface className="rounded-xl border border-kumo-line p-5">
        <h2 className="text-sm font-semibold">{heading}</h2>
        <p className="mt-1 text-xs text-kumo-subtle">{subtitle}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="tok-name">
                Token name
              </label>
              <Input
                id="tok-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="CI deploy token"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="tok-scope">
                Resource scope
              </label>
              <Input
                id="tok-scope"
                value={resourceScope}
                onChange={(e) => setResourceScope(e.target.value)}
                placeholder={defaultResourceScope}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="tok-exp">
                Expires in (days, 0 = never)
              </label>
              <Input
                id="tok-exp"
                type="number"
                min={0}
                value={expireDays}
                onChange={(e) => setExpireDays(e.target.value)}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium text-kumo-subtle">
              Permission scopes (intersected with principal permissions)
            </div>
            <div className="flex flex-wrap gap-2">
              {PERMISSION_SCOPES.map((scope) => {
                const active = selectedScopes.includes(scope);
                return (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => toggleScope(scope)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                      active
                        ? "border-orange-500 bg-orange-500/12 text-orange-600 dark:text-orange-400"
                        : "border-kumo-line bg-kumo-base text-kumo-subtle hover:bg-kumo-tint"
                    }`}
                  >
                    {scope}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              <PlusIcon size={14} />
              Create token
            </Button>
          </div>
        </form>
      </Surface>

      <Surface className="overflow-hidden rounded-xl border border-kumo-line">
        {isLoading ? (
          <div className="p-6 text-sm text-kumo-subtle">Loading tokens…</div>
        ) : tokens.length === 0 ? (
          <div className="p-8">
            <Empty
              icon={<KeyIcon size={28} />}
              title="No API tokens"
              description="Create a scoped API token above for CLI or CI/CD automation."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-kumo-line bg-kumo-elevated/60 text-xs uppercase text-kumo-subtle">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Prefix</th>
                  <th className="px-4 py-3 font-medium">Resource Scope</th>
                  <th className="px-4 py-3 font-medium">Permissions</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kumo-line">
                {tokens.map((t) => (
                  <tr key={t.id} className="hover:bg-kumo-tint/40">
                    <td className="px-4 py-3 font-medium">{t.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-kumo-subtle">{t.prefix}…</td>
                    <td className="px-4 py-3 font-mono text-xs text-kumo-subtle">{t.resourceScope || "all"}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {t.permissionScopes.map((sc) => (
                          <Badge key={sc} variant="outline">
                            {sc}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-kumo-subtle">{formatTimestamp(t.createTime)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          setErr(null);
                          try {
                            await onRevoke(t.id);
                          } catch (e) {
                            setErr(errorMessage(e));
                          }
                        }}
                      >
                        <TrashIcon size={14} />
                        Revoke
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
