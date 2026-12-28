import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { content } from "../../design/motion";
import { t } from "../../i18n";
import { systemControls, type AudioOutput } from "../../platform/services";
import { OutputList } from "../overview/QuickTiles";
import { MIXER_ROW } from "./Mixer";

/** The same system output selector as Overview, available without leaving Now Playing. */
export const AUDIO_OUTPUT_EXTRA = 4 * MIXER_ROW + 14;

export function AudioOutputPanel() {
  const [outputs, setOutputs] = useState<AudioOutput[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [switching, setSwitching] = useState(false);
  const alive = useRef(false);
  const busy = useRef(false);
  const generation = useRef(0);

  const refresh = async (preserveError = false) => {
    const request = ++generation.current;
    try {
      const list = await systemControls.outputs();
      if (alive.current && request === generation.current) {
        setOutputs(list);
        setReady(true);
        if (!preserveError) setError(false);
        return true;
      }
    } catch {
      if (alive.current && request === generation.current) {
        setError(true);
        setReady(true);
      }
    }
    return false;
  };

  useEffect(() => {
    alive.current = true;
    void refresh();
    const id = window.setInterval(() => {
      if (!busy.current) void refresh();
    }, 3000);
    return () => {
      alive.current = false;
      generation.current++;
      window.clearInterval(id);
    };
  }, []);

  const pick = async (id: string) => {
    if (busy.current || outputs.some((o) => o.id === id && o.default)) return;
    busy.current = true;
    generation.current++;
    setSwitching(true);
    setError(false);
    let failed = false;
    try {
      await systemControls.setOutput(id);
    } catch {
      failed = true;
      if (alive.current) setError(true);
    } finally {
      if (alive.current) {
        await refresh(failed);
        if (alive.current) setSwitching(false);
      }
      busy.current = false;
    }
  };

  return (
    <motion.div className="mt-2 flex min-h-0 flex-1 flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: content.enter }} exit={{ opacity: 0, transition: content.exit }}>
      <div className="flex h-[34px] shrink-0 items-center justify-between gap-2 px-2 text-caption">
        <span className="font-medium text-label">{t("Ausgabegerät")}</span>
        <span role="status" className="truncate text-label-3">
          {switching ? t("Audiogerät wird gewechselt") : error ? t("Audiogerät konnte nicht gelesen oder gewechselt werden") : !ready ? t("Audiogeräte werden geladen") : outputs.length === 0 ? t("Keine Audiogeräte") : ""}
        </span>
      </div>
      <div className={`min-h-0 overflow-y-auto ${switching ? "pointer-events-none opacity-50" : ""}`} aria-busy={switching}>
        <OutputList outputs={outputs} rows={3} onPick={(id) => void pick(id)} />
      </div>
    </motion.div>
  );
}
