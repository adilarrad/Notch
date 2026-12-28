import { useEffect, useState } from "react";
import { Heart, Star } from "../../ui/iconset";
import { between, changelog, useUnseen } from "../../lib/changelog";
import { checkForUpdate, installUpdate, update } from "../../lib/update";
import { openSponsors, openStoreReview } from "../../platform/services";
import { t } from "../../i18n";
import { Button } from "../../ui/controls";
import { ChangelogList } from "./ChangelogList";
import type { WhatsNew } from "./model";
import { dismissWhatsNew, opened } from "./store";

export function WhatsNewView() {
  const u = update.use();
  const unseen = useUnseen();
  const [news] = useState<WhatsNew>(() => opened.get() ?? (unseen[0] ? { kind: "updated", version: unseen[0].version } : null));
  const [installed] = useState(() => (unseen.length ? unseen : changelog.filter((e) => e.version === u.current)));
  useEffect(() => {
    if (news) dismissWhatsNew(news);
  }, [news]);
  const available = news?.kind === "available";
  const entries = available ? (u.notes && u.current ? between(u.notes, u.current, news.version) : []) : installed;
  const version = news?.version ?? u.current;
  useEffect(() => () => opened.set(null), []);

  return (
    <div className="flex h-full flex-col px-4 pt-1 pb-3">
      <h2 className="px-3 pb-1 text-title font-semibold text-label">
        {available ? `Notch ${version ?? ""} is available` : `New in Notch ${version ?? ""}`}
      </h2>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-width:none]" style={{ maskImage: "linear-gradient(180deg, #000 calc(100% - 20px), transparent)" }}>
        <ChangelogList entries={entries} />
      </div>
      <div className="mx-3 flex items-center gap-3 border-t border-separator pt-3">
        <p className="min-w-0 flex-1 text-caption text-label-3">Notch is based on Crest. You can support the original developer.</p>
        {u.store && (
          <Button icon={Star} onClick={openStoreReview}>{t("Crest bewerten")}</Button>
        )}
        <Button icon={Heart} primary={!available} onClick={openSponsors}>{t("Auf GitHub unterstützen")}</Button>
        {available && (u.phase === "downloading" ? (
          <span className="text-footnote text-label-2">Opening GitHub…</span>
        ) : u.phase === "available" ? (
          <Button primary onClick={() => void installUpdate()}>Open release</Button>
        ) : (
          <Button primary disabled={u.phase === "checking"} onClick={() => void checkForUpdate()}>{t("Erneut versuchen")}</Button>
        ))}
      </div>
    </div>
  );
}
