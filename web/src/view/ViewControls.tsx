type Toggle = { label: string; pressed: boolean; onToggle: () => void };

/** The switches for how the page looks and sounds, along the bottom of the map. */
export function ViewControls({ toggles }: { toggles: Toggle[] }) {
  return (
    <div className="view-controls">
      {toggles.map((toggle) => (
        <button key={toggle.label} aria-pressed={toggle.pressed} onClick={toggle.onToggle}>
          {toggle.label}
        </button>
      ))}
    </div>
  );
}
