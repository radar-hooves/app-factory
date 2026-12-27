const COMMANDS: &[&str] = &["status", "set_enabled", "rotate_token"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).build();
}
