// When a click on the globe lands on several things at once (a source and a nest in one city), a small
// list at the pointer says what each is: pick one to select it, or, after a right click with an
// aircraft selected, to fly there.
import { useEffect } from "react";
import { craftById } from "../../../sim/core/state";
import { destOf, focusFor, useGame, useStore } from "../../store";
import { markersInfo } from "../../markers";

export function MarkerPicker() {
  const g = useGame();
  const picker = useStore((s) => s.picker);
  const close = useStore((s) => s.closePicker);
  const focus = useStore((s) => s.focus);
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
  const craft = picker.order && focus?.kind === "aircraft" ? craftById(g, focus.id) : undefined;
  if (!rows.length) return null;
  const left = Math.min(picker.x + 12, window.innerWidth - 340);
  const top = Math.min(picker.y + 8, window.innerHeight - 40 - rows.length * 44);
  return (
    <div className="marker-picker panel" style={{ left, top }} role="menu">
      <div className="marker-picker-title">{craft ? `Fly ${craft.name} to` : "Here"}</div>
      {rows.map((r) => (
        <button
          key={r.id}
          className="marker-pick"
          role="menuitem"
          onClick={() => {
            const st = useStore.getState();
            if (craft) {
              const to = destOf(g, r.id);
              if (to) st.openDispatch(to, craft.id);
            } else {
              const f = focusFor(g, r.id);
              st.closePicker();
              if (f) st.focusOn(f);
            }
          }}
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
