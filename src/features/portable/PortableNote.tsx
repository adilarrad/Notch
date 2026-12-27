import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { portable } from "../../platform/services";
import { Row } from "../../ui/controls";

/** Explains portable storage without implying that the upstream updater is active. */
export function PortableNote() {
  const [info, setInfo] = useState<{ portable: boolean; writable: boolean } | null>(null);
  useEffect(() => void portable.info().then(setInfo), []);
  if (!info?.portable) return null;
  return (
    <Row icon="usb"
      label={t("Portable Kopie")}
      hint={
        info.writable
          ? t("Daten liegen im Ordner data neben Crest.exe").replaceAll("Crest.exe", "Notch.exe")
          : "Read-only folder: data is stored in your user profile. Notch updates are manual."
      }
    />
  );
}
