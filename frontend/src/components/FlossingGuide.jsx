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
  const [selected, setSelected] = useState(null);
  const teeth = [
    ...Array.from({ length: Math.max(0, Number(topTeeth) || 0) }, (_, i) => ({ key: `top-${i}`, label: `Upper tooth ${i + 1}` })),
    ...Array.from({ length: Math.max(0, Number(bottomTeeth) || 0) }, (_, i) => ({ key: `bottom-${i}`, label: `Lower tooth ${i + 1}` }))
  ];
  const active = teeth.find((tooth) => tooth.key === selected);
  const selectedIndex = teeth.findIndex((tooth) => tooth.key === selected);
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
                <button type="button" key={tooth.key} aria-pressed={selected === tooth.key}
                  className={`action-btn ${selected === tooth.key ? "" : "secondary"}`}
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
