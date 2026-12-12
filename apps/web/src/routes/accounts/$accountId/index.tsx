import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/accounts/$accountId/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/accounts/$accountId/settings",
      params: { accountId: params.accountId },
      replace: true,
    });
  },
});
