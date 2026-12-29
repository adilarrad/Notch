# Independent Notch identity

Notch retains Crest's interface, artwork, animations, functionality and GPL-3.0-only license except for the upstream service integrations described here. UPSTREAM.md records origin and attribution and ships in both installer resources and portable packages. Historical changelog entries, LICENSE, third-party licenses and upstream README remain available.

## Identity and isolation

The Tauri product is Notch with identifier io.github.adilarrad.notch. Cargo builds notch.exe and notch-notify.exe. The installer name, installation directory and uninstall identity derive from the new product and identifier. The portable ZIP uses its own Notch directory and Notch.portable marker. No Crest migration is performed.

The backend's application data, configuration, logs and cache paths use the new Tauri identifier. Named notification pipes, Windows classes, startup names, environment overrides, plugin origins, plugin manifests and application-specific temporary files use Notch names. Credentials use io.github.adilarrad.notch/ and the corresponding Keychain service, avoiding both Crest/ and the legacy Notch/ namespace shared with L4-Notchbar. Browser persistence uses io.github.adilarrad.notch: keys. The original credential migration was removed.

Generic WebView window labels and Tauri events remain scoped to the current application process. Standard Windows APIs, system media controls and third-party protocols retain their original names. These are shared operating-system facilities, so two apps can still compete for global shortcuts, taskbar modifications, notification suppression, camera/audio capture and display control. Identity isolation does not arbitrate those system-wide behaviors.

## Upstream service audit

- Updater registration, permission and public key/endpoint configuration are removed. Frontend checks and installation actions are inert, update timers are absent, and native portable update commands return a disabled error. No replacement server exists.
- The daily installation count has no timers or settings control and its native command always returns false.
- Pomelo download, executable discovery, purchase/recovery pages and licensing deep-link handling are disabled. Its engine cannot run through this bridge, even if files are copied into the new data directory. The original integrity and licensing checks remain intact. Files conversions and the Pomelo wheel are consequently unavailable. No paid feature is unlocked.
- The upstream downloadable wallpaper collection is disabled at its fetch boundary. Local wallpapers remain usable.
- Bug-report and support actions point to the Notch repository. Upstream project links remain as attribution and historical documentation.
- User-configured Discord OAuth, AI providers, financial accounts, Stripe dashboard, Cloudflare, calendar, translation and GitHub integrations retain their APIs and authorization checks. Public weather, map, lyrics and search services remain. These do not use Crest application credentials, and users must supply their own secrets in Notch's isolated store.
- Microsoft Store packaging is explicitly blocked until Notch has its own approved Store configuration. The legacy manifest's publisher and identity are replaced, and its license protocol declaration is removed. No Store submission is performed.

## Validation on Windows

Install Crest and Notch side by side in a disposable Windows VM. Confirm both installation directories, Start menu shortcuts and Apps entries differ. Uninstall Notch and verify Crest still starts with its original files and settings. Repeat with Notch portable and installed copies, including paths with spaces and a read-only portable directory.

Confirm a second Notch launch focuses only Notch, notch-notify reaches only Notch, and crest-notify still reaches Crest. Save different settings and secrets in each application. Confirm no pre-existing Crest or legacy Notch credentials appear in the new app. Check startup toggles and registry values independently, including an elevated launch. Test global-shortcut conflicts separately because only one app can own a shortcut.

Verify no update or telemetry requests occur at launch, after the old update intervals, or through Settings and What's New. Test that Pomelo install, license, purchase, recovery, wheel and old crest:// links cannot invoke upstream services. Check local wallpapers and the disabled remote collection. Run normal media, taskbar, notification, plugin and capture smoke tests. The existing artwork is intentionally retained.
