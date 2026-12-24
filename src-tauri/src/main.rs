// The Windows build is the web game in a window: everything happens in src/.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running OpenDawnstar");
}
