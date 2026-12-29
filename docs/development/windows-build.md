# Windows development build

Use **Actions → Build Notch Windows x64 → Run workflow**, choosing the development branch. GitHub requires a workflow with `workflow_dispatch` to exist on the default branch before manual dispatch becomes available. Review and merge the workflow PR when ready, then run it. No local Node, Rust, or Visual Studio installation is needed.

The workflow reuses upstream's pinned actions, Node 22, stable Rust, npm lockfile, Cargo lockfile, Tauri frontend build, NSIS configuration, and portable packaging script. GitHub's Windows runner supplies MSVC and the Windows SDK. npm and Cargo caches reduce subsequent build time. It runs TypeScript, JavaScript, translation and Rust checks before packaging.

Download the artifact from the completed run within seven days. It contains the unsigned NSIS installer, a portable ZIP with notch.exe and notch-notify.exe, the portable marker, GPL-3.0 and third-party licenses, upstream README, and a source ZIP with the build commit recorded. The frontend assets are embedded by Tauri. The upstream configuration declares license files as its external resources. The portable package uses the upstream resource layout.

The portable app requires Microsoft Edge WebView2 Runtime on the destination PC. Its README links to Microsoft's Evergreen runtime installer. The NSIS installer retains Tauri's default WebView2 bootstrapper behavior, which may require Internet access when the runtime is missing. No fixed WebView2 runtime is bundled.

Updater signature generation is disabled through a temporary build configuration. No upstream signing secrets or release permissions are needed. Unsigned executables may produce Windows SmartScreen prompts. Notch uses its own name, identifier and credential namespace, and its updater is disabled. See notch-identity.md for the upstream service audit and side-by-side Windows testing requirements.

Release and site deployment entry jobs run only in andrealo20/crest. Their dependent publishing jobs are skipped in this fork, including manual invocations. Ordinary upstream CI and the manual Mac smoke workflow remain available. The new build only uploads Actions artifacts and cannot publish a release with its read-only contents permission.

A fresh Windows build may take considerable time. Package registries, Rust downloads, NSIS downloads, GitHub Actions quotas and runner availability can cause external failures. Stable Rust and windows-latest follow upstream and can change over time. Inspect the first failing step before retrying. Successful packaging does not establish that desktop integrations work on a real Windows machine. Verify both installer and portable startup on Windows after downloading.
