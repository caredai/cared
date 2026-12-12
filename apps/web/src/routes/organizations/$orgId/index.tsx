import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/organizations/$orgId/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/organizations/$orgId/accounts",
      params: { orgId: params.orgId },
      replace: true,
    });
  },
});
