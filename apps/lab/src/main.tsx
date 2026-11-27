import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { LabProvider } from "./state.js";
import { GhostGlyph } from "./components/viz.js";
import { LabPage } from "./pages/Lab.js";
import { ChamberPage } from "./pages/Chamber.js";
import { BestiaryPage } from "./pages/Bestiary.js";
import { TrapPage } from "./pages/Trap.js";
import { WardPage } from "./pages/Ward.js";
import { ATLAS } from "./data.js";

const ROUTES = [
  { path: "/trap", label: "Trap", stage: "1", el: () => <TrapPage /> },
  { path: "/bestiary", label: "Bestiary", stage: "2", el: () => <BestiaryPage /> },
  { path: "/lab", label: "Laboratory", stage: "3", el: () => <LabPage /> },
  { path: "/chamber", label: "Chamber", stage: "4–5", el: () => <ChamberPage /> },
  { path: "/ward", label: "Ward", stage: "6", el: () => <WardPage /> },
] as const;

const current = () => {
  const p = location.hash.replace(/^#/, "") || "/lab";
  return ROUTES.find((r) => r.path === p) ?? ROUTES[2];
};

function App() {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const on = () => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/lab">
          <GhostGlyph size={26} />
          GHOST TRAP <small>haunted lab</small>
        </a>
        <nav className="nav" aria-label="Stages">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#${r.path}`} aria-current={route.path === r.path ? "page" : undefined}>
              <span className="stage">{r.stage}</span>
              {r.label}
            </a>
          ))}
        </nav>
        <span className="simlabel" title="Every run in this tab executes on a virtual clock with a seeded PRNG; nothing touches a real network except the Trapper's probes.">deterministic simulation lab · virtual clock</span>
      </header>
      {ATLAS.errors.length > 0 && <p className="error small">Specimens that failed validation and are hidden: {ATLAS.errors.join(" · ")}</p>}
      <main>{route.el()}</main>
      <footer className="foot">
        Pass / fail here is decided only by each app's deterministic invariants, never by a model. HauntBench bugs are planted and disclosed. For your own app, use the
        Playwright CLI (<code>npx ghost-trap release</code>). Code MIT · GhostAtlas specimens CC-BY-4.0.
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LabProvider>
      <App />
    </LabProvider>
  </StrictMode>,
);
