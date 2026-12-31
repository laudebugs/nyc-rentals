import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main>
      <h1>NYC Rentals</h1>
      <p>Open NYC apartment-building and transit explorer on Cloudflare Workers.</p>
    </main>
  );
}
