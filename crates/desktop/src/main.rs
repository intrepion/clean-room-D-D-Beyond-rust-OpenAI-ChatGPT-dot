mod render;
use render::Gpu;
use std::{io::Read, sync::Arc};
use wayfarer_desktop::LedgerView;
use wayfarer_rules::{MAX_DOCUMENT, RollMode};
use winit::{
    application::ApplicationHandler,
    dpi::LogicalSize,
    event::{ElementState, WindowEvent},
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    keyboard::{Key, NamedKey},
    window::{Window, WindowId},
};
struct App {
    view: LedgerView,
    gpu: Option<Gpu>,
    roll: String,
    error: Option<String>,
    smoke: bool,
}
impl ApplicationHandler for App {
    fn resumed(&mut self, ev: &ActiveEventLoop) {
        if self.gpu.is_none() {
            match ev.create_window(
                Window::default_attributes()
                    .with_title("Wayfarer Ledger")
                    .with_inner_size(LogicalSize::new(800., 600.))
                    .with_min_inner_size(LogicalSize::new(360., 420.)),
            ) {
                Ok(w) => match pollster::block_on(Gpu::new(Arc::new(w), ev.owned_display_handle()))
                {
                    Ok(g) => {
                        g.window.request_redraw();
                        self.gpu = Some(g)
                    }
                    Err(e) => {
                        self.error = Some(e);
                        ev.exit()
                    }
                },
                Err(e) => {
                    self.error = Some(e.to_string());
                    ev.exit()
                }
            }
        }
    }
    fn window_event(&mut self, ev: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(g) = self.gpu.as_mut() else { return };
        match event {
            WindowEvent::CloseRequested => ev.exit(),
            WindowEvent::Resized(_) => {
                g.resize();
                g.window.request_redraw()
            }
            WindowEvent::RedrawRequested => {
                let mut lines = self.view.lines();
                lines.push(self.roll.clone());
                match g.draw(&lines) {
                    Ok(true) if self.smoke => ev.exit(),
                    Ok(_) => (),
                    Err(e) => {
                        self.error = Some(e);
                        ev.exit()
                    }
                }
            }
            WindowEvent::KeyboardInput { event, .. }
                if event.state == ElementState::Pressed && !event.repeat =>
            {
                match event.logical_key {
                    Key::Named(NamedKey::Escape) => ev.exit(),
                    Key::Named(NamedKey::ArrowLeft) => self.view.navigate(false),
                    Key::Named(NamedKey::ArrowRight) => self.view.navigate(true),
                    Key::Named(NamedKey::Tab) => self.view.cycle_section(),
                    Key::Named(NamedKey::ArrowUp) => self.view.navigate_page(false),
                    Key::Named(NamedKey::ArrowDown) => self.view.navigate_page(true),
                    Key::Character(s) if s.eq_ignore_ascii_case("r") => {
                        let mut bytes = [0; 4];
                        for _ in 0..8 {
                            if getrandom::fill(&mut bytes).is_err() {
                                break;
                            }
                            if let Ok(r) = wayfarer_rules::roll(
                                20,
                                1,
                                0,
                                RollMode::Normal,
                                &[u32::from_le_bytes(bytes)],
                            ) {
                                self.roll = format!("d20: {}", r.total);
                                break;
                            }
                        }
                    }
                    _ => return,
                }
                g.window.request_redraw();
            }
            _ => (),
        }
    }
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let path = args
        .next()
        .ok_or("Usage: wayfarer <collection.json> [--smoke]")?;
    let mut bytes = Vec::new();
    std::fs::File::open(path)?
        .take((MAX_DOCUMENT + 1) as u64)
        .read_to_end(&mut bytes)?;
    let view = LedgerView::load(&bytes)?;
    let smoke = args.next().as_deref() == Some("--smoke");
    let mut app = App {
        view,
        gpu: None,
        roll: "Dice ready".into(),
        error: None,
        smoke,
    };
    let events = EventLoop::new()?;
    events.set_control_flow(ControlFlow::Wait);
    events.run_app(&mut app)?;
    if let Some(e) = app.error {
        return Err(e.into());
    }
    Ok(())
}
