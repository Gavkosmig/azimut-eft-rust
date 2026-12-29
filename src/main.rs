#![windows_subsystem = "windows"]
mod autoshot;
mod engine;
mod feed;
mod host;
mod ocr;
mod raid;
mod roads;
mod update;
fn main() {
    host::run()
}
