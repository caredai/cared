import type { ApiToken } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, ClipboardText, Empty, Input, Surface, Table } from "@cloudflare/kumo";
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

      <Surface className="rounded-xl px-5 py-4">
        <div className="grid gap-1">
          <h2 className="text-base font-semibold">{heading}</h2>
          <p className="text-xs text-kumo-subtle">{subtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="tok-name">
                Token name
              </label>
              <Input
                id="tok-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="CI deploy token"
                className="w-full"
                required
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
                className="w-full"
              />
            </div>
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
              className="w-full font-mono text-[0.9em]"
            />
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
                    aria-pressed={active}
                    onClick={() => toggleScope(scope)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[0.9em] focus-visible:outline-2 focus-visible:outline-kumo-focus ${
                      active
                        ? "border-kumo-brand bg-kumo-tint font-medium text-kumo-default"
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

      {isLoading ? (
        <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">Loading tokens…</Surface>
      ) : tokens.length === 0 ? (
        <Empty
          icon={<KeyIcon size={28} />}
          title="No API tokens"
          description="Create a scoped API token above for CLI or CI/CD automation."
        />
      ) : (
        <Surface className="overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Name</Table.Head>
                  <Table.Head>Prefix</Table.Head>
                  <Table.Head>Resource scope</Table.Head>
                  <Table.Head>Permissions</Table.Head>
                  <Table.Head>Created</Table.Head>
                  <Table.Head className="text-right">Action</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {tokens.map((t) => (
                  <Table.Row key={t.id}>
                    <Table.Cell className="font-medium">{t.name}</Table.Cell>
                    <Table.Cell className="font-mono text-[0.9em] text-kumo-subtle">{t.prefix}…</Table.Cell>
                    <Table.Cell className="font-mono text-[0.9em] text-kumo-subtle">
                      {t.resourceScope || "all"}
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-wrap gap-1">
                        {t.permissionScopes.map((sc) => (
                          <Badge key={sc} variant="outline">
                            {sc}
                          </Badge>
                        ))}
                      </div>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">{formatTimestamp(t.createTime)}</Table.Cell>
                    <Table.Cell className="text-right">
                      <div className="flex justify-end">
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
                      </div>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        </Surface>
      )}
    </div>
  );
}
