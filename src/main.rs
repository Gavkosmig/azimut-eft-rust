#![windows_subsystem = "windows"]
mod engine;
mod feed;
mod host;
fn main() {
    host::run()
}
