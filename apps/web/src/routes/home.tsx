import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "~/components/HomePage.tsx";
import { useSession } from "~/lib/clients.ts";

export const Route = createFileRoute("/home")({ component: PublicHomeRoute });

function PublicHomeRoute() {
  const { data: session } = useSession();
  return <HomePage authenticated={Boolean(session?.authenticated)} userEmail={session?.user?.email} />;
}
