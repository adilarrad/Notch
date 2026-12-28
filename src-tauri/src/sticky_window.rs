//! Detached sticky notes. Only the notch may create or close a note by ID; a detached
//! editor may query its own geometry, change its own pin state, or close itself.
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[derive(Clone, Copy, Deserialize, Serialize)]
pub struct Geometry {
    x: i32,
    y: i32,
    width: f64,
    height: f64,
}

fn valid_id(id: &str) -> bool {
    id == "quick" || (id.len() == 32 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}
fn label(id: &str) -> Result<String, String> {
    if valid_id(id) { Ok(format!("sticky-{id}")) } else { Err("Invalid note ID".into()) }
}
fn own(window: &WebviewWindow) -> Result<(), String> {
    if window.label().strip_prefix("sticky-").is_some_and(valid_id) { Ok(()) } else { Err("Not a sticky note window".into()) }
}
fn error(e: tauri::Error) -> String { e.to_string() }

#[tauri::command]
pub async fn sticky_window_open(id: String, pinned: bool, geometry: Option<Geometry>, app: AppHandle) -> Result<(), String> {
    let name = label(&id)?;
    if let Some(window) = app.get_webview_window(&name) {
        window.show().map_err(error)?;
        return window.set_focus().map_err(error);
    }
    if app.webview_windows().keys().filter(|s| s.starts_with("sticky-")).count() >= 12 {
        return Err("Close a desktop note before opening another (maximum 12).".into());
    }
    let g = geometry.filter(|g| g.width.is_finite() && g.height.is_finite() && (200.0..=1600.0).contains(&g.width) && (160.0..=1600.0).contains(&g.height));
    let (w, h) = g.map(|g| (g.width, g.height)).unwrap_or((300.0, 280.0));
    let builder = WebviewWindowBuilder::new(&app, &name, WebviewUrl::App("sticky.html".into()))
        .title("Notch Sticky Note")
        .inner_size(w, h)
        .min_inner_size(200.0, 160.0)
        .resizable(true)
        .decorations(true)
        .always_on_top(pinned)
        .visible(false)
        .center()
        .on_navigation(crate::own_page);
    let builder = match crate::portable::data_dir() { Some(dir) => builder.data_directory(dir), None => builder };
    let window = builder.build().map_err(error)?;
    // Never put the saved title bar on a disconnected monitor. Coordinates are physical,
    // dimensions are logical so a changed monitor DPI does not multiply the window size.
    if let Some(g) = g {
        let on_screen = window.available_monitors().unwrap_or_default().iter().any(|m| {
            let a = m.work_area();
            let x = i64::from(g.x); let y = i64::from(g.y);
            let left = i64::from(a.position.x); let top = i64::from(a.position.y);
            x >= left && y >= top && x + 100 <= left + i64::from(a.size.width) && y + 40 <= top + i64::from(a.size.height)
        });
        if on_screen { let _ = window.set_position(PhysicalPosition::new(g.x, g.y)); }
    }
    #[cfg(windows)]
    crate::capture::exclude_if_capturing(&app);
    #[cfg(not(windows))]
    crate::sharing::protect_new(&app);
    window.show().map_err(error)?;
    window.set_focus().map_err(error)
}

#[tauri::command]
pub async fn sticky_window_close_note(id: String, app: AppHandle) -> Result<(), String> {
    match app.get_webview_window(&label(&id)?) {
        Some(window) => window.destroy().map_err(error),
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn sticky_window_geometry(window: WebviewWindow) -> Result<Geometry, String> {
    own(&window)?;
    let p = window.outer_position().map_err(error)?;
    let size = window.inner_size().map_err(error)?;
    let scale = window.scale_factor().map_err(error)?;
    if !scale.is_finite() || scale <= 0.0 { return Err("Invalid display scale".into()); }
    Ok(Geometry { x: p.x, y: p.y, width: f64::from(size.width) / scale, height: f64::from(size.height) / scale })
}

#[tauri::command]
pub async fn sticky_window_pin(pinned: bool, window: WebviewWindow) -> Result<(), String> {
    own(&window)?;
    window.set_always_on_top(pinned).map_err(error)
}

#[tauri::command]
pub async fn sticky_window_close(window: WebviewWindow) -> Result<(), String> {
    own(&window)?;
    window.destroy().map_err(error)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_id_shapes_are_used_as_labels() {
        assert_eq!(label("quick").unwrap(), "sticky-quick");
        assert!(label("0123456789abcdef0123456789abcdef").is_ok());
        for id in ["notch", "../../settings", "", "ABC", "sticky-quick"] { assert!(label(id).is_err()); }
    }
}
