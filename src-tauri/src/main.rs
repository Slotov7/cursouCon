#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(error) = cursoucon_lib::run() {
        eprintln!("Falha ao iniciar o CursouCon: {error}");
    }
}
