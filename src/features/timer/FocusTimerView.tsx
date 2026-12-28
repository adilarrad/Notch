import { useEffect, useState } from "react";
import { Gauge } from "../../ui/iconset";
import { HeaderActions, HeaderButton, SlotScope } from "../../notch/header";
import { TimerView } from "./TimerView";
import { FocusDashboard } from "./FocusDashboard";
import { timer } from "./store";

/** One tool and one header: the original Timer renders its actions into a nested slot
 * beside the stats button. The timer's content and dimensions stay unchanged. */
export function FocusTimerView() {
  const [showStats, setShowStats] = useState(false);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const finished = timer.use((s) => s.finished);
  // Preserve the original finished/alarm controls, even if statistics were open.
  useEffect(() => { if (finished) setShowStats(false); }, [finished]);
  return <>
    <HeaderActions>
      <div ref={setSlot} className="grid" />
      <HeaderButton label={showStats ? "Return to timer" : "Focus statistics"} active={showStats} disabled={finished} onClick={() => setShowStats(v=>!v)}><Gauge size={14} weight="bold" /></HeaderButton>
    </HeaderActions>
    {showStats && !finished ? <FocusDashboard /> : <SlotScope.Provider value={slot}><TimerView /></SlotScope.Provider>}
  </>;
}
