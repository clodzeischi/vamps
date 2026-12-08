// When a click on the globe lands on several things at once (a source and a nest in one city), a small
// list at the pointer says what each is: pick one to select it. (A right click with a jet selected has
// its own menu: OrderMenu.)
import { useEffect } from "react";
import { useGame, useStore } from "../../store";
import { markersInfo } from "../../markers";

export function MarkerPicker() {
  const g = useGame();
  const picker = useStore((s) => s.picker);
  const close = useStore((s) => s.closePicker);
  useEffect(() => {
    if (!picker) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".marker-picker")) close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [picker, close]);
  if (!picker) return null;
  const rows = markersInfo(g, picker.ids);
  if (!rows.length) return null;
  const left = Math.min(picker.x + 12, window.innerWidth - 340);
  const top = Math.min(picker.y + 8, window.innerHeight - 40 - rows.length * 44);
  return (
    <div className="marker-picker panel" style={{ left, top }} role="menu">
      <div className="marker-picker-title">Here</div>
      {rows.map((r) => (
        <button
          key={r.id}
          className="marker-pick"
          role="menuitem"
          // One of several, picked: as if it had been clicked alone (a base with jets opens out).
          onClick={() => useStore.getState().pickMarkers([r.id], picker.x, picker.y)}
        >
          <span className={`dot ${r.dot}`} />
          <span className="marker-pick-body">
            <span className="marker-pick-kind">{r.kind}</span>
            <span className="marker-pick-label">{r.label}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
