import { AccountRole } from "@cared/proto/cared/account/v1/account_pb";
import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Empty, Input, Select, Surface } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { ACCOUNT_ROLE_OPTIONS, accountClient, accountRoleLabel, errorMessage, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/groups")({
  component: AccountGroupsPage,
});

function AccountGroupsPage() {
  const t = useT();
  const { accountId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data: groupsRes, isLoading } = useQuery({
    queryKey: queryKeys.accountGroups(accountId),
    queryFn: () => accountClient.listAccountGroups({ accountId }),
  });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [role, setRole] = useState<AccountRole>(AccountRole.AUDITOR);
  const [emailsText, setEmailsText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const groups = groupsRes?.groups ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErr(null);
    setSubmitting(true);
    try {
      const memberEmails = emailsText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await accountClient.createAccountGroup({
        accountId,
        name: name.trim(),
        description: description.trim(),
        role,
        memberEmails,
      });
      setName("");
      setDescription("");
      setEmailsText("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.accountGroups(accountId) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConsoleShell
      accountId={accountId}
      title={t("console.acctGroupsTitle", { name: acctRes?.account?.name ?? t("console.colAccount") })}
      description={t("console.acctGroupsDescription")}
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">{t("console.createAcctGroupTitle")}</h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-name">
                  {t("console.groupNameLabel")}
                </label>
                <Input
                  id="g-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("console.groupNamePlaceholder")}
                  className="w-full"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-role">
                  {t("console.grantedRoleLabel")}
                </label>
                <Select
                  id="g-role"
                  value={String(role)}
                  onValueChange={(v) => {
                    if (v) setRole(Number(v) as AccountRole);
                  }}
                  items={ACCOUNT_ROLE_OPTIONS.map((opt) => ({
                    label: accountRoleLabel(opt.value, t),
                    value: String(opt.value),
                  }))}
                  className="w-full"
                >
                  {ACCOUNT_ROLE_OPTIONS.map((opt) => (
                    <Select.Option key={opt.value} value={String(opt.value)}>
                      {accountRoleLabel(opt.value, t)}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-desc">
                  {t("console.descriptionLabel")}
                </label>
                <Input
                  id="g-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("console.descriptionPlaceholder")}
                  className="w-full"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-emails">
                {t("console.memberEmailsLabel")}
              </label>
              <Input
                id="g-emails"
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                placeholder={t("console.memberEmailsPlaceholder")}
                className="w-full"
              />
            </div>

            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              <PlusIcon size={14} />
              {t("console.createGroupButton")}
            </Button>
          </form>
        </Surface>

        {isLoading ? (
          <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">{t("console.loadingGroups")}</Surface>
        ) : groups.length === 0 ? (
          <Empty
            icon={<UsersThreeIcon size={28} />}
            title={t("console.noAcctGroupsTitle")}
            description={t("console.noAcctGroupsDesc")}
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
            <div className="divide-y divide-kumo-hairline">
              {groups.map((g) => (
                <div key={g.id} className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{g.name}</span>
                      <Badge variant="secondary">{accountRoleLabel(g.role, t)}</Badge>
                    </div>
                    {g.description && <p className="mt-0.5 text-xs text-kumo-subtle">{g.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.memberEmails.length === 0 ? (
                        <span className="text-xs text-kumo-subtle">{t("console.noMembers")}</span>
                      ) : (
                        g.memberEmails.map((em) => (
                          <Badge key={em} variant="outline">
                            {em}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      setErr(null);
                      try {
                        await accountClient.deleteAccountGroup({ accountId, groupId: g.id });
                        await queryClient.invalidateQueries({
                          queryKey: queryKeys.accountGroups(accountId),
                        });
                      } catch (e) {
                        setErr(errorMessage(e));
                      }
                    }}
                  >
                    <TrashIcon size={14} />
                    {t("common.delete")}
                  </Button>
                </div>
              ))}
            </div>
          </Surface>
        )}
      </div>
    </ConsoleShell>
  );
}
