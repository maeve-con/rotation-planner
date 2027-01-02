import { useState } from "react";
import credits from "../../data/credits.json";
import { Dialog } from "./Dialog";

interface Credit { name: string; url: string; for: string; licence?: string }

/** Everyone whose work PPDP is built on. The list is data/credits.json. */
export function CreditsDialog({ onClose }: { onClose: () => void }) {
  const [licences, setLicences] = useState<string | null>(null);
  return (
    <Dialog title="Credits" onClose={onClose}>
      <p className="note">PPDP is an unofficial fan tool. None of the people or sites here made it or endorse it.</p>
      {(credits as { title: string; note?: string; items: Credit[] }[]).map((g) => (
        <section key={g.title} className="credits">
          <h3>{g.title}</h3>
          {g.note && <p className="note">{g.note}</p>}
          <dl>{g.items.map((c) => <div key={c.name}><dt>{c.name}<small>{c.url.replace(/^https:\/\/(www\.)?|\/$/g, "")}</small></dt><dd>{c.for}{c.licence && <small>{c.licence}</small>}</dd></div>)}</dl>
        </section>
      ))}
      {licences ? <pre className="licences" tabIndex={0} aria-label="Full licences">{licences}</pre> : <button onClick={() => void Promise.all([import("../assets/licenses.txt?raw"), import("../assets/licenses-rust.txt?raw")]).then((all) => setLicences(all.map((m) => m.default).join("\n\n")))}>Show the full licences</button>}
    </Dialog>
  );
}
