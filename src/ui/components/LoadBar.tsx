// Aircraft load as a segmented bar: one segment per thing aboard, its width
// its load, coloured by kind (docs/design/base.md).
export interface LoadItem {
  id: string;
  label: string;
  load: number;
  kind:
    | "operative"
    | "scientist"
    | "engineer"
    | "analyst"
    | "bio"
    | "goods"
    | "kit"
    | "weapons"
    | "ammo"
    | "armour";
}

export function LoadBar({
  items,
  capacity,
  ticks = true,
}: {
  items: LoadItem[];
  capacity: number;
  /** A tick at every unit (an aircraft's seats); off for a big capacity (storage). */
  ticks?: boolean;
}) {
  const used = items.reduce((t, i) => t + i.load, 0);
  const over = used > capacity;
  const scale = Math.max(capacity, used);
  return (
    <div className={`loadbar${over ? " over" : ""}`} title={`${Math.ceil(used)} of ${capacity}`}>
      <div className="loadbar-track">
        {items.map((i) => (
          <span
            key={i.id}
            className={`seg ${i.kind}`}
            style={{ width: `${(100 * i.load) / scale}%` }}
            title={`${i.label} (${Math.ceil(i.load)})`}
          />
        ))}
        {Array.from({ length: ticks ? Math.ceil(scale) - 1 : 0 }, (_, k) => (
          <span key={`t${k}`} className="tick" style={{ left: `${(100 * (k + 1)) / scale}%` }} />
        ))}
      </div>
      <span className="loadbar-num">
        {Math.ceil(used)} / {capacity}
      </span>
    </div>
  );
}
