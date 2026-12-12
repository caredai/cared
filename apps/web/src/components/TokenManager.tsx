import type { ApiToken } from "@cared/proto/cared/account/v1/account_pb";
import { useI18n, useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Empty, Input, Surface, Table } from "@cloudflare/kumo";
import { CheckIcon, CopyIcon, KeyIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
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
  const t = useT();
  const { locale } = useI18n();
  const [name, setName] = useState("");
  const [resourceScope, setResourceScope] = useState(defaultResourceScope);
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["accounts:read", "members:read", "audit:read"]);
  const [expireDays, setExpireDays] = useState("90");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [createdPlaintext, setCreatedPlaintext] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErr(null);
    setSubmitting(true);
    try {
      const { secret } = await onCreate({
        name: name.trim(),
        resourceScope: resourceScope.trim() || defaultResourceScope,
        permissionScopes: selectedScopes,
        expireDays: Number.parseInt(expireDays, 10) || 0,
      });
      setCreatedPlaintext(secret);
      setCopied(false);
      setName("");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const copyToken = async () => {
    if (!createdPlaintext) return;
    await navigator.clipboard.writeText(createdPlaintext);
    setCopied(true);
  };

  return (
    <div className="space-y-6">
      {createdPlaintext && (
        <Banner variant="alert">
          <div className="flex flex-col gap-2">
            <div className="font-medium">{t("console.tokenOnceTitle")}</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-kumo-base px-2.5 py-1 font-mono text-[0.9em] text-kumo-default ring ring-kumo-line">
                {createdPlaintext}
              </code>
              <Button variant="secondary" size="sm" onClick={copyToken}>
                {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                {copied ? t("console.tokenCopied") : t("console.tokenCopy")}
              </Button>
            </div>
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
                {t("console.tokenNameLabel")}
              </label>
              <Input
                id="tok-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("console.tokenNamePlaceholder")}
                className="w-full"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="tok-exp">
                {t("console.tokenExpiresLabel")}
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
              {t("console.tokenScopeLabel")}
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
            <div className="mb-2 text-xs font-medium text-kumo-subtle">{t("console.tokenPermissionsLabel")}</div>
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
              {t("console.createTokenButton")}
            </Button>
          </div>
        </form>
      </Surface>

      {isLoading ? (
        <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">{t("console.loadingTokens")}</Surface>
      ) : tokens.length === 0 ? (
        <Empty
          icon={<KeyIcon size={28} />}
          title={t("console.noTokensTitle")}
          description={t("console.noTokensDesc")}
        />
      ) : (
        <Surface className="overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>{t("console.colName")}</Table.Head>
                  <Table.Head>{t("console.colPrefix")}</Table.Head>
                  <Table.Head>{t("console.colResourceScope")}</Table.Head>
                  <Table.Head>{t("console.colPermissions")}</Table.Head>
                  <Table.Head>{t("console.colCreated")}</Table.Head>
                  <Table.Head className="text-right">{t("console.colAction")}</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {tokens.map((tok) => (
                  <Table.Row key={tok.id}>
                    <Table.Cell className="font-medium">{tok.name}</Table.Cell>
                    <Table.Cell className="font-mono text-[0.9em] text-kumo-subtle">{tok.prefix}…</Table.Cell>
                    <Table.Cell className="font-mono text-[0.9em] text-kumo-subtle">
                      {tok.resourceScope || t("common.all")}
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-wrap gap-1">
                        {tok.permissionScopes.map((sc) => (
                          <Badge key={sc} variant="outline">
                            {sc}
                          </Badge>
                        ))}
                      </div>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      {formatTimestamp(tok.createTime, locale)}
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            setErr(null);
                            try {
                              await onRevoke(tok.id);
                            } catch (e) {
                              setErr(errorMessage(e));
                            }
                          }}
                        >
                          <TrashIcon size={14} />
                          {t("common.revoke")}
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
