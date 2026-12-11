import { Button } from "@cloudflare/kumo";
import { PlusIcon } from "@phosphor-icons/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Cared</h1>
      <p className="text-kumo-subtle">Build, deploy and run web applications at the edge.</p>
      <div>
        <Button variant="primary" icon={PlusIcon}>
          New project
        </Button>
      </div>
    </main>
  );
}
