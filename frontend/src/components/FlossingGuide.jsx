import { useState } from "react";

const OPTIONS = [
  ["none", "None"],
  ["left-inside", "Left Inside"],
  ["left-outside", "Left Outside"],
  ["right-inside", "Right Inside"],
  ["right-outside", "Right Outside"]
];

/** Flossing is intentionally independent of brushing focus and music timing. */
export default function FlossingGuide({ topTeeth = 0, bottomTeeth = 0, modes = {}, onModesChange, onContinue }) {
  const [selected, setSelected] = useState("top-0");
  const teeth = [
    ...Array.from({ length: Math.max(0, Number(topTeeth) || 0) }, (_, i) => ({ key: `top-${i}`, label: `Upper tooth ${i + 1}` })),
    ...Array.from({ length: Math.max(0, Number(bottomTeeth) || 0) }, (_, i) => ({ key: `bottom-${i}`, label: `Lower tooth ${i + 1}` }))
  ];
  const active = teeth.find((tooth) => tooth.key === selected) || teeth[0] || null;
  const selectedIndex = active ? teeth.findIndex((tooth) => tooth.key === active.key) : -1;
  const update = (value) => {
    if (!active) return;
    onModesChange({ ...modes, [active.key]: value });
  };
  return (
    <section className="card" aria-label="Flossing guide">
      <h2>Flossing</h2>
      <p>Choose a tooth to record the areas your hygienist wants you to focus on. Left and right refer to the tooth as shown, not the side of your mouth.</p>
      <p>Gently guide floss between adjacent teeth, curve it around each tooth in a C shape, and move it along each side without snapping into the gums.</p>
      <div style={{ display: "grid", gap: "1rem" }}>
        {["top", "bottom"].map((jaw) => (
          <div key={jaw}>
            <h3>{jaw === "top" ? "Upper teeth" : "Lower teeth"}</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {teeth.filter((tooth) => tooth.key.startsWith(jaw + "-")).map((tooth) => (
                <button type="button" key={tooth.key} aria-pressed={active?.key === tooth.key}
                  className={`action-btn ${active?.key === tooth.key ? "" : "secondary"}`}
                  onClick={() => setSelected(tooth.key)}
                  title={`${tooth.label}: ${modes[tooth.key] || "none"}`}>
                  {tooth.label.replace(/^Upper tooth |^Lower tooth /, "")}
                  {modes[tooth.key] && modes[tooth.key] !== "none" ? " •" : ""}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {teeth.length === 0 && <p role="status">Add teeth in the Teeth tab to select flossing focus areas.</p>}
      {active && (
        <div style={{ maxWidth: 440, margin: "1rem auto" }}>
          <svg viewBox="0 0 400 200" role="img" aria-label={`Tooth diagram showing ${(modes[active.key] || "none").replaceAll("-", " ")} focus for ${active.label}`} style={{ width: "100%", height: "auto" }}>
            <rect x="0" y="0" width="400" height="200" rx="16" fill="#e8f5f5" />
            <path d="M105 35 Q68 28 72 80 L84 153 Q91 182 114 166 L139 130 L163 166 Q188 181 196 150 L207 80 Q210 28 172 35 Q140 48 105 35Z" fill="#fff" stroke="#477a83" strokeWidth="3" />
            <path d="M237 35 Q200 28 204 80 L216 153 Q223 182 246 166 L271 130 L295 166 Q320 181 328 150 L339 80 Q342 28 304 35 Q272 48 237 35Z" fill="#fff" stroke="#477a83" strokeWidth="3" />
            <path d="M200 10 Q190 40 200 68 Q211 95 200 124" fill="none" stroke="#2379bb" strokeWidth="5" strokeLinecap="round" strokeDasharray="9 5" />
            {(() => {
              const mode = modes[active.key] || "none";
              if (mode === "none") return null;
              const left = mode.startsWith("left");
              const inside = mode.endsWith("inside");
              const x = left ? 79 : 334;
              return <path d={`M${x} ${inside ? 92 : 42} q${left ? -13 : 13} 20 0 45`} fill="none" stroke="#e27b35" strokeWidth="9" strokeLinecap="round" />;
            })()}
            <text x="115" y="193" textAnchor="middle" fontSize="15" fill="#214d56">Left</text>
            <text x="280" y="193" textAnchor="middle" fontSize="15" fill="#214d56">Right</text>
          </svg>
          <p style={{ textAlign: "center" }}>Blue dashed line: floss path. Orange: selected focus area (schematic).</p>
        </div>
      )}
      {active && (
        <div className="card" role="group" aria-label={`Flossing focus for ${active.label}`}>
          <h3>{active.label} — Hygienist focus</h3>
          <fieldset>
            <legend>Which side needs extra attention?</legend>
            {OPTIONS.map(([value, label]) => (
              <label key={value} style={{ display: "block", padding: "0.35rem" }}>
                <input type="radio" name="floss-focus" checked={(modes[active.key] || "none") === value} onChange={() => update(value)} /> {label}
              </label>
            ))}
          </fieldset>
          <button type="button" className="action-btn secondary" disabled={selectedIndex <= 0} onClick={() => setSelected(teeth[selectedIndex - 1].key)}>Previous tooth</button>{" "}
          <button type="button" className="action-btn secondary" disabled={selectedIndex >= teeth.length - 1} onClick={() => setSelected(teeth[selectedIndex + 1].key)}>Next tooth</button>
        </div>
      )}
      <p>Flossing focus is separate from brushing. Music and automatic floss timing are not enabled in this first version.</p>
      <button type="button" className="action-btn" onClick={onContinue}>Continue to Brushing</button>
    </section>
  );
}
