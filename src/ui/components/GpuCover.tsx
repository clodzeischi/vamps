// While the browser has taken a 3D view's context away (memory, a GPU switch), the screen is
// covered until three has rebuilt it: clicks made meanwhile would land on a frozen page.
import { useEffect, useState } from "react";
import { onContextChange } from "../../render/gpu";
import { Emblem } from "./Emblem";

export function GpuCover() {
  const [lost, setLost] = useState(false);
  useEffect(() => onContextChange(setLost), []);
  if (!lost) return null;
  return (
    <div className="loading-screen gpu-cover" role="status">
      <div className="loading-inner">
        <Emblem size={112} className="loading-emblem" />
        <div className="loading-sub">Restoring the display…</div>
        <div className="loading-bar">
          <span />
        </div>
      </div>
    </div>
  );
}
