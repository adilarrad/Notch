//! WebView2 media permissions: preserve camera access for the app, and allow microphone access
//! only in Notch's trusted dashboard origin for voice notes. External origins and plugin frames
//! remain denied. Grants are not saved in the profile; Windows privacy controls still apply.

use tauri::WebviewWindow;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2PermissionRequestedEventArgs3, COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DENY,
};
use webview2_com::PermissionRequestedEventHandler;
use windows::core::{Interface, PWSTR};

pub fn install(window: &WebviewWindow) {
    let dashboard = window.label() == "notch";
    let _ = window.with_webview(move |webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else { return };
        let handler = PermissionRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            args.PermissionKind(&mut kind)?;
            let mut uri = PWSTR::null();
            args.Uri(&mut uri)?;
            let page = uri.to_string().unwrap_or_default();
            windows::Win32::System::Com::CoTaskMemFree(Some(uri.0 as _));
            let Some(allow) = verdict(kind, &page, dashboard) else { return Ok(()) };
            if let Ok(args3) = args.cast::<ICoreWebView2PermissionRequestedEventArgs3>() {
                let _ = args3.SetSavesInProfile(false);
            }
            args.SetState(if allow { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })
        }));
        let mut token = Default::default();
        let _ = core.add_PermissionRequested(&handler, &mut token);
    });
}

/// Allow, deny, or None to leave other kinds (clipboard and the rest) as they were.
fn verdict(kind: COREWEBVIEW2_PERMISSION_KIND, uri: &str, dashboard: bool) -> Option<bool> {
    match kind {
        COREWEBVIEW2_PERMISSION_KIND_CAMERA => Some(tauri::Url::parse(uri).is_ok_and(|u| crate::own_page(&u))),
        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE => Some(dashboard && tauri::Url::parse(uri).is_ok_and(|u| {
            matches!(u.scheme(), "http" | "https") && u.username().is_empty() && u.password().is_none() &&
                (u.host_str() == Some("tauri.localhost") ||
                    (cfg!(debug_assertions) && u.host_str() == Some("localhost") && u.port() == Some(1420)))
        })),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ;

    #[test]
    fn media_only_for_trusted_pages() {
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_CAMERA, "http://tauri.localhost/", true), Some(true));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_CAMERA, "http://crestplugin.localhost/demo/index.html", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_CAMERA, "https://example.com/", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_CAMERA, "not a url", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "http://tauri.localhost/", true), Some(true));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "http://tauri.localhost/", false), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "http://crestplugin.localhost/demo/index.html", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "https://example.com/", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "about:blank", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, "not a url", true), Some(false));
        assert_eq!(verdict(COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, "http://tauri.localhost/", true), None);
    }
}
