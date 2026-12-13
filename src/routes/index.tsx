import { createFileRoute } from "@tanstack/react-router";
import { QueueApp } from "@/components/queue-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <QueueApp />;
}
