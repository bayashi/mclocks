use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Arc,
};
use tauri::State;

use crate::web_server::{WebConfig, normalize_editor_repos_dir};

const IS_DEV: bool = tauri::is_dev();

#[derive(Serialize, Deserialize, Debug)]
pub struct Clock {
    #[serde(default = "df_name")]
    pub name: String,
    #[serde(default = "df_timezone")]
    pub timezone: String,
    pub countdown: Option<String>,
    pub target: Option<String>,
}

fn df_name() -> String {
    "UTC".to_string()
}
fn df_timezone() -> String {
    "UTC".to_string()
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(untagged)]
pub enum InFontSize {
    Int(i32),
    Str(String),
}

fn df_clocks() -> Vec<Clock> {
    let mut cls: Vec<Clock> = Vec::new();
    cls.push(Clock {
        name: df_name(),
        timezone: df_timezone(),
        countdown: None,
        target: None,
    });

    cls
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardConfig {
    #[serde(default)]
    pub disabled: bool,
    #[serde(default = "df_max_clip_number")]
    pub max_clip_number: i32,
    #[serde(default = "df_clipboard_window_width")]
    pub window_width: i32,
    #[serde(default = "df_clipboard_window_height")]
    pub window_height: i32,
    #[serde(default)]
    pub close_on_copy: bool,
}

fn df_max_clip_number() -> i32 {
    10
}

fn df_clipboard_window_width() -> i32 {
    420
}

fn df_clipboard_window_height() -> i32 {
    480
}

impl Default for ClipboardConfig {
    fn default() -> Self {
        Self {
            disabled: false,
            max_clip_number: df_max_clip_number(),
            window_width: df_clipboard_window_width(),
            window_height: df_clipboard_window_height(),
            close_on_copy: false,
        }
    }
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "df_clocks")]
    pub clocks: Vec<Clock>,
    #[serde(default = "df_font")]
    pub font: String,
    #[serde(default = "df_size")]
    #[serde(alias = "fontSize")]
    pub size: InFontSize,
    #[serde(default = "df_color")]
    #[serde(alias = "fontColor")]
    pub color: String,
    #[serde(default = "df_format")]
    #[serde(alias = "formatDateTime")]
    pub format: String,
    #[serde(default)]
    pub format2: Option<String>,
    #[serde(default = "df_locale")]
    #[serde(alias = "localeDateTime")]
    pub locale: String,
    #[serde(default)]
    #[serde(alias = "alwaysOnTop")]
    pub forefront: bool,
    #[serde(default = "df_margin")]
    pub margin: String,
    #[serde(default = "df_timer_icon")]
    pub timer_icon: String,
    #[serde(default)]
    pub without_notification: bool,
    #[serde(default = "df_max_timer_clock_number")]
    pub max_timer_clock_number: i32,
    #[serde(default = "df_epoch_clock_name")]
    pub epoch_clock_name: String,
    #[serde(default)]
    pub usetz: bool,
    #[serde(default)]
    pub convtz: String,
    #[serde(default = "df_disable_hover")]
    pub disable_hover: bool,
    #[serde(default)]
    pub web: Option<WebConfig>,
    #[serde(default)]
    pub clipboard: ClipboardConfig,
    /// Status labels for the TODO panel. Order is cycle order in the UI.
    #[serde(default = "df_todo_statuses")]
    pub todo_statuses: Vec<String>,
}

fn df_font() -> String {
    "Courier, monospace".to_string()
}
fn df_size() -> InFontSize {
    InFontSize::Int(14)
}
fn df_color() -> String {
    "#fff".to_string()
}
fn df_format() -> String {
    "MM-DD ddd HH:mm".to_string()
}
fn df_locale() -> String {
    "en".to_string()
}
fn df_margin() -> String {
    "1.65em".to_string()
}
fn df_timer_icon() -> String {
    "⧖ ".to_string()
}
fn df_max_timer_clock_number() -> i32 {
    5
}
fn df_epoch_clock_name() -> String {
    "Epoch".to_string()
}
fn df_disable_hover() -> bool {
    true
}
fn df_todo_statuses() -> Vec<String> {
    vec![
        "WILL".to_string(),
        "DOING".to_string(),
        "BLOCKED".to_string(),
        "DONE".to_string(),
    ]
}

fn get_config_file() -> String {
    let config_file = "config.json";
    if IS_DEV {
        format!("dev.{}", config_file)
    } else {
        config_file.to_string()
    }
}

const OLD_CONFIG_DIR: &str = if IS_DEV { "mclocks.dev" } else { "mclocks" };

fn get_old_config_app_path() -> String {
    vec![OLD_CONFIG_DIR, &get_config_file()].join("/")
}

pub fn get_config_app_path(identifier: &String) -> String {
    vec![identifier, get_config_file().as_str()].join("/")
}

#[tauri::command]
pub fn get_config_path(state: State<'_, Arc<ContextConfig>>) -> Result<String, String> {
    let base_dir = BaseDirs::new().ok_or("Failed to get base dir")?;
    let config_path = base_dir
        .config_dir()
        .join(get_config_app_path(&state.app_identifier));
    // config_path is just a path string if it doesn't exist, and no matter there is the old config file.
    // It's only to open new config file path on frontend.
    Ok(config_path.to_string_lossy().to_string())
}

fn read_config_file(config_path: &PathBuf, old_config_path: &PathBuf) -> Result<String, String> {
    if config_path.exists() {
        fs::read_to_string(config_path).map_err(|e| e.to_string())
    } else if old_config_path.exists() {
        fs::read_to_string(old_config_path).map_err(|e| e.to_string())
    } else {
        Ok("{\n  \n}\n".to_string())
    }
}

fn ensure_config_file_exists(config_path: &PathBuf, config_json: &str) -> Result<(), String> {
    fs::create_dir_all(config_path.parent().ok_or("Invalid config path")?)
        .map_err(|e| e.to_string())?;
    let mut config_file = fs::File::create(config_path).map_err(|e| e.to_string())?;
    config_file
        .write_all(config_json.as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn parse_config_json_to_value(config_json: &str) -> Result<serde_json::Value, String> {
    // Parse config as JSON5 to allow JSONC-like syntax (comments and trailing commas).
    json5::from_str::<serde_json::Value>(config_json)
        .map_err(|e| vec!["JSON config: ", &e.to_string()].join(""))
}

pub fn load_app_config_for_identifier(app_identifier: &str) -> Result<AppConfig, String> {
    let base_dir = BaseDirs::new().ok_or("Failed to get base dir")?;
    let config_path = base_dir
        .config_dir()
        .join(get_config_app_path(&app_identifier.to_string()));
    let old_config_path = base_dir.config_dir().join(get_old_config_app_path());
    let config_json = read_config_file(&config_path, &old_config_path)?;
    if !config_path.exists() {
        ensure_config_file_exists(&config_path, &config_json)?;
    }

    let config_value = parse_config_json_to_value(&config_json)?;
    serde_json::from_value(config_value).map_err(|e| vec!["JSON config: ", &e.to_string()].join(""))
}

#[tauri::command]
pub fn load_config(state: State<'_, Arc<ContextConfig>>) -> Result<AppConfig, String> {
    load_app_config_for_identifier(&state.app_identifier)
}

pub fn save_clipboard_window_dimensions(
    app_identifier: &str,
    width: i32,
    height: i32,
) -> Result<(), String> {
    let width = width.max(200).min(2000);
    let height = height.max(200).min(2000);
    let base_dir = BaseDirs::new().ok_or("Failed to get base dir")?;
    let config_path = base_dir
        .config_dir()
        .join(get_config_app_path(&app_identifier.to_string()));
    let old_config_path = base_dir.config_dir().join(get_old_config_app_path());
    let config_json = read_config_file(&config_path, &old_config_path)?;
    if !config_path.exists() {
        ensure_config_file_exists(&config_path, &config_json)?;
    }
    let mut root = parse_config_json_to_value(&config_json)?;
    let obj = root
        .as_object_mut()
        .ok_or("Config root must be a JSON object")?;
    let clip_val = obj
        .entry("clipboard".to_string())
        .or_insert_with(|| serde_json::json!({}));
    let clip_obj = clip_val
        .as_object_mut()
        .ok_or("clipboard must be an object")?;
    clip_obj.insert("windowWidth".to_string(), serde_json::json!(width));
    clip_obj.insert("windowHeight".to_string(), serde_json::json!(height));
    let out = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
    fs::write(&config_path, out).map_err(|e| e.to_string())?;
    Ok(())
}

fn config_paths_for_identifier(app_identifier: &str) -> Result<(PathBuf, PathBuf), String> {
    let base_dir = BaseDirs::new().ok_or("Failed to get base dir")?;
    let config_path = base_dir
        .config_dir()
        .join(get_config_app_path(&app_identifier.to_string()));
    let old_config_path = base_dir.config_dir().join(get_old_config_app_path());
    Ok((config_path, old_config_path))
}

/// Reads config.json as a raw JSON value, keeping keys that `AppConfig` does not model.
pub fn load_config_value_for_identifier(app_identifier: &str) -> Result<serde_json::Value, String> {
    let (config_path, old_config_path) = config_paths_for_identifier(app_identifier)?;
    let config_json = read_config_file(&config_path, &old_config_path)?;
    parse_config_json_to_value(&config_json)
}

/// Checks that `value` is a config that `load_config` would accept, and that
/// the web paths exist (mclocks reports those as errors at startup).
fn validate_config_value(value: &serde_json::Value) -> Result<(), String> {
    if !value.is_object() {
        return Err("Config root must be a JSON object".to_string());
    }
    let config = serde_json::from_value::<AppConfig>(value.clone())
        .map_err(|e| format!("JSON config: {}", e))?;
    if let Some(web) = &config.web {
        if !Path::new(&web.root).exists() {
            return Err(format!("web.root not exists: {}", web.root));
        }
        if let Some(repos_dir) = web.editor.as_ref().and_then(|e| e.repos_dir.as_ref()) {
            normalize_editor_repos_dir(repos_dir)?;
        }
    }
    Ok(())
}

fn backup_path_for(config_path: &Path) -> PathBuf {
    let mut name = config_path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(".bak");
    config_path.with_file_name(name)
}

/// Validates `value`, copies the current file to `<name>.bak`, then writes `value` as pretty JSON.
/// Comments in a JSONC config are not kept; the backup holds the previous text.
fn write_config_value(config_path: &Path, value: &serde_json::Value) -> Result<(), String> {
    validate_config_value(value)?;
    fs::create_dir_all(config_path.parent().ok_or("Invalid config path")?)
        .map_err(|e| e.to_string())?;
    if config_path.exists() {
        fs::copy(config_path, backup_path_for(config_path))
            .map_err(|e| format!("Failed to back up config: {}", e))?;
    }
    let mut out = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    out.push('\n');
    fs::write(config_path, out).map_err(|e| e.to_string())
}

pub fn save_config_value_for_identifier(
    app_identifier: &str,
    value: &serde_json::Value,
) -> Result<(), String> {
    let (config_path, _) = config_paths_for_identifier(app_identifier)?;
    write_config_value(&config_path, value)
}

pub struct ContextConfig {
    pub app_identifier: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_get_config_app_path() {
        let identifier = "test.app".to_string();
        let path = get_config_app_path(&identifier);

        // Should contain identifier and config file name
        assert!(path.contains(&identifier), "Path should contain identifier");
        assert!(
            path.contains("config.json") || path.contains("dev.config.json"),
            "Path should contain config file name"
        );

        // Should use forward slash as separator
        assert!(
            path.contains("/"),
            "Path should use forward slash separator"
        );

        // Should have format: identifier/config_file
        let parts: Vec<&str> = path.split('/').collect();
        assert_eq!(parts.len(), 2, "Path should have exactly 2 parts");
        assert_eq!(parts[0], identifier, "First part should be identifier");
        assert!(
            parts[1].contains("config.json"),
            "Second part should contain config.json"
        );
    }

    #[test]
    fn test_read_config_file_new_exists() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        let old_config_path = temp_dir.path().join("old_config.json");

        let test_content = r#"{"clocks": [{"name": "Test"}]}"#;
        fs::write(&config_path, test_content).expect("Failed to write config file");

        let result = read_config_file(&config_path, &old_config_path);
        assert!(result.is_ok(), "Should successfully read new config file");
        assert_eq!(result.unwrap(), test_content, "Content should match");
    }

    #[test]
    fn test_read_config_file_old_exists() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        let old_config_path = temp_dir.path().join("old_config.json");

        let test_content = r#"{"clocks": [{"name": "Old"}]}"#;
        fs::write(&old_config_path, test_content).expect("Failed to write old config file");

        let result = read_config_file(&config_path, &old_config_path);
        assert!(result.is_ok(), "Should successfully read old config file");
        assert_eq!(result.unwrap(), test_content, "Content should match");
    }

    #[test]
    fn test_read_config_file_neither_exists() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        let old_config_path = temp_dir.path().join("old_config.json");

        let result = read_config_file(&config_path, &old_config_path);
        assert!(result.is_ok(), "Should return default empty JSON");
        assert_eq!(
            result.unwrap(),
            "{\n  \n}\n",
            "Should return default empty JSON"
        );
    }

    #[test]
    fn test_ensure_config_file_exists() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        let config_json = r#"{"clocks": [{"name": "Test"}]}"#;

        let result = ensure_config_file_exists(&config_path, config_json);
        assert!(result.is_ok(), "Should successfully create config file");

        // Verify file exists and has correct content
        assert!(config_path.exists(), "Config file should exist");
        let content = fs::read_to_string(&config_path).expect("Failed to read config file");
        assert_eq!(content, config_json, "File content should match");
    }

    #[test]
    fn test_ensure_config_file_exists_with_subdir() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("subdir").join("config.json");
        let config_json = r#"{"font": "Arial"}"#;

        let result = ensure_config_file_exists(&config_path, config_json);
        assert!(
            result.is_ok(),
            "Should successfully create config file with subdirectory"
        );

        // Verify file exists and subdirectory was created
        assert!(config_path.exists(), "Config file should exist");
        assert!(
            config_path.parent().unwrap().exists(),
            "Subdirectory should exist"
        );

        let content = fs::read_to_string(&config_path).expect("Failed to read config file");
        assert_eq!(content, config_json, "File content should match");
    }

    #[test]
    fn test_ensure_config_file_exists_invalid_path() {
        let config_path = std::path::PathBuf::from("/");
        let config_json = r#"{"test": "value"}"#;

        let result = ensure_config_file_exists(&config_path, config_json);
        assert!(result.is_err(), "Should fail with invalid path");
        assert!(
            result.unwrap_err().contains("Invalid config path"),
            "Error message should indicate invalid path"
        );
    }

    #[test]
    fn test_app_config_deserialize_empty() {
        let json = "{}";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize empty JSON");
        let config = result.unwrap();

        // Check default values
        assert_eq!(config.clocks.len(), 1, "Should have default clock");
        assert_eq!(
            config.clocks[0].name, "UTC",
            "Default clock name should be UTC"
        );
        assert_eq!(
            config.clocks[0].timezone, "UTC",
            "Default clock timezone should be UTC"
        );
        assert_eq!(
            config.font, "Courier, monospace",
            "Default font should be Courier, monospace"
        );
        assert_eq!(config.color, "#fff", "Default color should be #fff");
        assert_eq!(
            config.format, "MM-DD ddd HH:mm",
            "Default format should match"
        );
        assert_eq!(config.locale, "en", "Default locale should be en");
        assert_eq!(config.margin, "1.65em", "Default margin should be 1.65em");
        assert_eq!(config.timer_icon, "⧖ ", "Default timer icon should match");
        assert_eq!(
            config.max_timer_clock_number, 5,
            "Default max timer clock number should be 5"
        );
        assert_eq!(
            config.epoch_clock_name, "Epoch",
            "Default epoch clock name should be Epoch"
        );
        assert_eq!(
            config.disable_hover, true,
            "Default disable_hover should be true"
        );
        assert_eq!(config.forefront, false, "Default forefront should be false");
        assert_eq!(
            config.without_notification, false,
            "Default without_notification should be false"
        );
        assert_eq!(config.usetz, false, "Default usetz should be false");
        assert_eq!(config.convtz, "", "Default convtz should be empty");
        assert!(config.format2.is_none(), "Default format2 should be None");
        assert!(config.web.is_none(), "Default web should be None");

        assert_eq!(config.clipboard.max_clip_number, 10);
        assert_eq!(config.clipboard.window_width, 420);
        assert_eq!(config.clipboard.window_height, 480);
        assert!(!config.clipboard.close_on_copy);
        assert!(!config.clipboard.disabled);
        assert_eq!(
            config.todo_statuses,
            vec![
                "WILL".to_string(),
                "DOING".to_string(),
                "BLOCKED".to_string(),
                "DONE".to_string()
            ],
            "Default todo statuses should be WILL / DOING / BLOCKED / DONE"
        );
    }

    #[test]
    fn test_clipboard_config_deserialize_camel_case() {
        let json = r#"{
            "clocks": [{"name": "UTC", "timezone": "UTC"}],
            "clipboard": {
                "maxClipNumber": 100,
                "windowWidth": 512,
                "windowHeight": 640,
                "closeOnCopy": true,
                "disabled": true
            }
        }"#;
        let config: AppConfig = serde_json::from_str(json).expect("clipboard JSON");

        assert_eq!(config.clipboard.max_clip_number, 100);
        assert_eq!(config.clipboard.window_width, 512);
        assert_eq!(config.clipboard.window_height, 640);
        assert!(config.clipboard.close_on_copy);
        assert!(config.clipboard.disabled);
    }

    #[test]
    fn test_clipboard_config_partial_uses_field_defaults() {
        let json = r#"{
            "clocks": [{"name": "UTC", "timezone": "UTC"}],
            "clipboard": {"closeOnCopy": true}
        }"#;
        let config: AppConfig = serde_json::from_str(json).expect("partial clipboard JSON");

        assert!(config.clipboard.close_on_copy);
        assert_eq!(config.clipboard.max_clip_number, 10);
        assert_eq!(config.clipboard.window_width, 420);
        assert_eq!(config.clipboard.window_height, 480);
        assert!(!config.clipboard.disabled);
    }

    #[test]
    fn test_app_config_deserialize_partial() {
        let json = "{\
            \"clocks\": [{\"name\": \"JST\", \"timezone\": \"Asia/Tokyo\"}],\
            \"font\": \"Arial\",\
            \"color\": \"#000\"\
        }";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize partial JSON");
        let config = result.unwrap();

        // Check specified values
        assert_eq!(config.clocks.len(), 1, "Should have one clock");
        assert_eq!(config.clocks[0].name, "JST", "Clock name should be JST");
        assert_eq!(
            config.clocks[0].timezone, "Asia/Tokyo",
            "Clock timezone should be Asia/Tokyo"
        );
        assert_eq!(config.font, "Arial", "Font should be Arial");
        assert_eq!(config.color, "#000", "Color should be #000");

        // Check default values are still applied
        assert_eq!(
            config.format, "MM-DD ddd HH:mm",
            "Default format should still apply"
        );
        assert_eq!(config.locale, "en", "Default locale should still apply");
    }

    #[test]
    fn test_app_config_deserialize_full() {
        let json = "{\
            \"clocks\": [\
                {\"name\": \"UTC\", \"timezone\": \"UTC\"},\
                {\"name\": \"JST\", \"timezone\": \"Asia/Tokyo\"}\
            ],\
            \"font\": \"Courier New\",\
            \"size\": 16,\
            \"color\": \"#ff0000\",\
            \"format\": \"HH:mm:ss\",\
            \"format2\": \"YYYY-MM-DD\",\
            \"locale\": \"ja\",\
            \"forefront\": true,\
            \"margin\": \"2em\",\
            \"timerIcon\": \"⏱\",\
            \"withoutNotification\": true,\
            \"maxTimerClockNumber\": 10,\
            \"epochClockName\": \"Unix Time\",\
            \"usetz\": true,\
            \"convtz\": \"Asia/Tokyo\",\
            \"disableHover\": false\
        }";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize full JSON");
        let config = result.unwrap();

        assert_eq!(config.clocks.len(), 2, "Should have two clocks");
        assert_eq!(config.font, "Courier New", "Font should match");
        assert_eq!(config.color, "#ff0000", "Color should match");
        assert_eq!(config.format, "HH:mm:ss", "Format should match");
        assert_eq!(
            config.format2,
            Some("YYYY-MM-DD".to_string()),
            "Format2 should match"
        );
        assert_eq!(config.locale, "ja", "Locale should match");
        assert_eq!(config.forefront, true, "Forefront should be true");
        assert_eq!(config.margin, "2em", "Margin should match");
        assert_eq!(config.timer_icon, "⏱", "Timer icon should match");
        assert_eq!(
            config.without_notification, true,
            "Without notification should be true"
        );
        assert_eq!(
            config.max_timer_clock_number, 10,
            "Max timer clock number should match"
        );
        assert_eq!(
            config.epoch_clock_name, "Unix Time",
            "Epoch clock name should match"
        );
        assert_eq!(config.usetz, true, "Usetz should be true");
        assert_eq!(config.convtz, "Asia/Tokyo", "Convtz should match");
        assert_eq!(config.disable_hover, false, "Disable hover should be false");
    }

    #[test]
    fn test_app_config_deserialize_invalid_json() {
        let json = "{ invalid json }";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_err(), "Should fail to deserialize invalid JSON");
    }

    #[test]
    fn test_parse_config_json_to_value_allows_comments() {
        let json = "{\n  // line comment\n  \"font\": \"Arial\"\n}";
        let result = parse_config_json_to_value(json);
        assert!(result.is_ok(), "Should parse JSONC comments");
    }

    #[test]
    fn test_parse_config_json_to_value_allows_trailing_commas() {
        let json = "{\n  \"font\": \"Arial\",\n  \"clocks\": [],\n}";
        let result = parse_config_json_to_value(json);
        assert!(result.is_ok(), "Should parse trailing commas");
    }

    #[test]
    fn test_clock_deserialize_empty() {
        let json = "{}";
        let result: Result<Clock, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize empty Clock JSON");
        let clock = result.unwrap();

        assert_eq!(clock.name, "UTC", "Default name should be UTC");
        assert_eq!(clock.timezone, "UTC", "Default timezone should be UTC");
        assert!(clock.countdown.is_none(), "Countdown should be None");
        assert!(clock.target.is_none(), "Target should be None");
    }

    #[test]
    fn test_clock_deserialize_partial() {
        let json = "{\"name\": \"JST\"}";
        let result: Result<Clock, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize partial Clock JSON");
        let clock = result.unwrap();

        assert_eq!(clock.name, "JST", "Name should be JST");
        assert_eq!(
            clock.timezone, "UTC",
            "Default timezone should still be UTC"
        );
        assert!(clock.countdown.is_none(), "Countdown should be None");
        assert!(clock.target.is_none(), "Target should be None");
    }

    #[test]
    fn test_clock_deserialize_full() {
        let json = "{\
            \"name\": \"EST\",\
            \"timezone\": \"America/New_York\",\
            \"countdown\": \"10:00\",\
            \"target\": \"2024-01-01 12:00:00\"\
        }";
        let result: Result<Clock, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize full Clock JSON");
        let clock = result.unwrap();

        assert_eq!(clock.name, "EST", "Name should match");
        assert_eq!(clock.timezone, "America/New_York", "Timezone should match");
        assert_eq!(
            clock.countdown,
            Some("10:00".to_string()),
            "Countdown should match"
        );
        assert_eq!(
            clock.target,
            Some("2024-01-01 12:00:00".to_string()),
            "Target should match"
        );
    }

    #[test]
    fn test_in_font_size_deserialize_int() {
        let json = "14";
        let result: Result<InFontSize, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize integer");
        match result.unwrap() {
            InFontSize::Int(value) => assert_eq!(value, 14, "Integer value should match"),
            _ => panic!("Should be Int variant"),
        }
    }

    #[test]
    fn test_in_font_size_deserialize_str() {
        let json = "\"16px\"";
        let result: Result<InFontSize, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize string");
        match result.unwrap() {
            InFontSize::Str(value) => assert_eq!(value, "16px", "String value should match"),
            _ => panic!("Should be Str variant"),
        }
    }

    #[test]
    fn test_app_config_size_int() {
        let json = "{\"size\": 18}";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize size as integer");
        match result.unwrap().size {
            InFontSize::Int(value) => assert_eq!(value, 18, "Size should be 18"),
            _ => panic!("Size should be Int variant"),
        }
    }

    #[test]
    fn test_app_config_size_str() {
        let json = "{\"size\": \"20px\"}";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize size as string");
        match result.unwrap().size {
            InFontSize::Str(value) => assert_eq!(value, "20px", "Size should be 20px"),
            _ => panic!("Size should be Str variant"),
        }
    }

    #[test]
    fn test_app_config_size_alias_font_size() {
        let json = "{\"fontSize\": 22}";
        let result: Result<AppConfig, _> = serde_json::from_str(json);

        assert!(result.is_ok(), "Should deserialize fontSize alias");
        match result.unwrap().size {
            InFontSize::Int(value) => assert_eq!(value, 22, "Size should be 22"),
            _ => panic!("Size should be Int variant"),
        }
    }

    #[test]
    fn test_write_config_value_backs_up_and_keeps_unknown_keys() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        let original = "{\n  // my comment\n  \"font\": \"Arial\",\n}\n";
        fs::write(&config_path, original).expect("Failed to write config file");

        let value = serde_json::json!({
            "font": "Consolas",
            "todoStatuses": ["A", "B"],
            "unknownKey": {"x": 1}
        });
        write_config_value(&config_path, &value).expect("Should write config");

        let backup = fs::read_to_string(temp_dir.path().join("config.json.bak"))
            .expect("Backup should exist");
        assert_eq!(backup, original, "Backup should hold the previous text");

        let written = fs::read_to_string(&config_path).expect("Config should exist");
        let parsed = parse_config_json_to_value(&written).expect("Written config should parse");
        assert_eq!(
            parsed, value,
            "Written config should round-trip, unknown keys included"
        );
        let keys: Vec<&String> = parsed.as_object().unwrap().keys().collect();
        assert_eq!(
            keys,
            ["font", "todoStatuses", "unknownKey"],
            "Key order should be kept"
        );
    }

    #[test]
    fn test_write_config_value_without_existing_file() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("sub").join("config.json");

        write_config_value(&config_path, &serde_json::json!({"size": 16}))
            .expect("Should create config");

        assert!(config_path.exists(), "Config should be created");
        assert!(
            !temp_dir.path().join("sub").join("config.json.bak").exists(),
            "No backup when there was no previous file"
        );
    }

    #[test]
    fn test_write_config_value_rejects_invalid_config() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let config_path = temp_dir.path().join("config.json");
        fs::write(&config_path, "{}").expect("Failed to write config file");

        assert!(
            write_config_value(&config_path, &serde_json::json!([1, 2])).is_err(),
            "Root must be an object"
        );
        assert!(
            write_config_value(&config_path, &serde_json::json!({"clocks": "nope"})).is_err(),
            "clocks must be an array"
        );
        assert_eq!(
            fs::read_to_string(&config_path).unwrap(),
            "{}",
            "Invalid config must not touch the file"
        );
        assert!(
            !temp_dir.path().join("config.json.bak").exists(),
            "Invalid config must not create a backup"
        );
    }

    #[test]
    fn test_validate_config_value_checks_web_root() {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let root = temp_dir.path().to_string_lossy().to_string();
        let missing = temp_dir
            .path()
            .join("missing")
            .to_string_lossy()
            .to_string();

        assert!(validate_config_value(&serde_json::json!({"web": {"root": root}})).is_ok());
        let err = validate_config_value(&serde_json::json!({"web": {"root": missing}}))
            .expect_err("Missing web.root should be rejected");
        assert!(
            err.contains("web.root"),
            "Error should name web.root: {}",
            err
        );
        let err = validate_config_value(&serde_json::json!({
            "web": {"root": root, "editor": {"reposDir": missing}}
        }))
        .expect_err("Missing web.editor.reposDir should be rejected");
        assert!(
            err.contains("reposDir"),
            "Error should name reposDir: {}",
            err
        );
    }
}
