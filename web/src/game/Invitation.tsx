import { useState } from "react";
import { gameLink } from "../api.ts";

/** How others get into this game: its link for their browser, and the command that brings a car. */
export function Invitation() {
  const link = gameLink();
  return (
    <details>
      <summary>Invite players, bring a car</summary>
      <Copyable label="The game's link, for a browser" text={link} />
      <Copyable
        label="To bring a car from a machine with Docker"
        text={`npm run car -- "${link}"`}
      />
      <p className="hint">
        Anybody with the link can join, and change the game. The car opens this page by itself.
      </p>
    </details>
  );
}

function Copyable({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <section className="copyable">
      <h2>{label}</h2>
      <code>{text}</code>
      {navigator.clipboard && <button onClick={copy}>{copied ? "Copied" : "Copy"}</button>}
    </section>
  );
}
