slint::include_modules!();

fn main() -> Result<(), slint::PlatformError> {
    let ui = AppWindow::new()?;

    let handle = ui.as_weak();
    ui.on_next(move || {
        if let Some(ui) = handle.upgrade() {
            ui.set_code_step(true);
        }
    });

    let handle = ui.as_weak();
    ui.on_back(move || {
        if let Some(ui) = handle.upgrade() {
            ui.set_code_step(false);
        }
    });

    ui.run()
}
