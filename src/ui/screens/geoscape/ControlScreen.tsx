// The management screens (ui/control.ts), each opened by its button in the top bar.
import { CONTROL_TABS, type ControlTab } from "../../control";
import { Icon } from "../../components/Icon";
import { CloseX } from "../../components/CloseX";
import { useStore } from "../../store";
import { ArchiveScreen } from "./ArchiveScreen";
import { BloodlinesScreen } from "./BloodlinesScreen";
import { DetailsScreen } from "./DetailsScreen";
import { MarketScreen } from "./MarketScreen";
import { OperationsScreen } from "./OperationsScreen";
import { ResearchScreen } from "./ResearchScreen";
import { BasesSection } from "./SidePanels";

const SECTIONS: Record<ControlTab, () => React.JSX.Element> = {
  installations: BasesSection,
  operations: OperationsScreen,
  research: ResearchScreen,
  bloodlines: BloodlinesScreen,
  market: MarketScreen,
  details: DetailsScreen,
  archive: ArchiveScreen,
};

/** One management screen, picked by its button in the top bar (screens/Geoscape.tsx). */
export function ControlScreen({ tab }: { tab: ControlTab }) {
  const close = useStore((s) => s.closeOverlay);
  const def = CONTROL_TABS.find((t) => t.id === tab)!;
  const Section = SECTIONS[tab];
  return (
    <div className="base-view control-view" role="dialog" aria-label={def.label}>
      <header className="base-view-head control-head">
        <span className="control-title">
          <Icon name={def.icon} size={20} />
          {def.label}
        </span>
        <CloseX onClick={close} />
      </header>
      <Section />
    </div>
  );
}
