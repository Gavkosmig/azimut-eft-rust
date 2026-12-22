#![windows_subsystem = "windows"]
mod autoshot;
mod engine;
mod feed;
mod host;
mod update;
fn main() {
    host::run()
}
