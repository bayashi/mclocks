//! Config editor window (Ctrl+O): edit config.json through a form.

use std::sync::Arc;

use tauri::WebviewWindowBuilder;
use tauri::webview::Url;
use tauri::{AppHandle, Manager, Runtime, State, WebviewUrl};

use crate::config::{
    ContextConfig, load_config_value_for_identifier, save_config_value_for_identifier,
};

pub const WINDOW_LABEL: &str = "config";

const IS_DEV: bool = tauri::is_dev();

const DEFAULT_WIDTH: f64 = 760.0;
const DEFAULT_HEIGHT: f64 = 720.0;

fn build_panel_url() -> WebviewUrl {
    if IS_DEV {
        return Url::parse("http://localhost:1430/")
            .map(WebviewUrl::External)
            .unwrap_or_else(|_| WebviewUrl::App("index.html".into()));
    }
    WebviewUrl::App("index.html".into())
}

fn reveal_config_editor<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = app.get_webview_window(WINDOW_LABEL) else {
        return;
    };
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn show_config_editor<R: Runtime>(app: &AppHandle<R>) {
    if app.get_webview_window(WINDOW_LABEL).is_some() {
        reveal_config_editor(app);
        return;
    }

    // Build from a worker thread via run_on_main_thread, as sticky and TODO do:
    // calling build() while the invoke or tray handler waits on the main thread deadlocks.
    let url = build_panel_url();
    let app_h = app.clone();
    std::thread::spawn(move || {
        let app_for_build = app_h.clone();
        let _ = app_h.run_on_main_thread(move || {
            let win = match WebviewWindowBuilder::new(&app_for_build, WINDOW_LABEL, url)
                .title("mclocks config")
                .resizable(true)
                .minimizable(true)
                .maximizable(true)
                .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
                .min_inner_size(420.0, 320.0)
                .visible(false)
                .center()
                .build()
            {
                Ok(w) => w,
                Err(e) => {
                    eprintln!("[config] failed to build window: {}", e);
                    return;
                }
            };
            let _ = win.show();
            let _ = win.set_focus();
        });
    });
}

#[tauri::command]
pub fn config_editor_show(app: AppHandle) -> Result<(), String> {
    show_config_editor(&app);
    Ok(())
}

/// Returns config.json as a raw JSON object, including keys the form does not edit.
#[tauri::command]
pub fn config_editor_load(
    state: State<'_, Arc<ContextConfig>>,
) -> Result<serde_json::Value, String> {
    load_config_value_for_identifier(&state.app_identifier)
}

#[tauri::command]
pub fn config_editor_save(
    state: State<'_, Arc<ContextConfig>>,
    config: serde_json::Value,
) -> Result<(), String> {
    save_config_value_for_identifier(&state.app_identifier, &config)
}

/// Restarts mclocks so the saved config takes effect.
#[tauri::command]
pub fn config_editor_restart(app: AppHandle) {
    // Restart from a separate thread: AppHandle::restart then goes through
    // RunEvent::Exit, where the single-instance plugin releases its lock.
    // Restarting on the main thread skips that event, and the new process
    // would see the old one still running and quit.
    std::thread::spawn(move || {
        app.restart();
    });
}
