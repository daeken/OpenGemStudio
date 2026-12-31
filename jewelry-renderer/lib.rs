//! MIT-licensed CPU preview kernel for OpenGemStudio. One private instance
//! per worker. The host only passes packed arrays produced by our TS modeler.
mod math;
mod studio;
mod trace;
use math::*;
use std::cell::RefCell;
use studio::Camera;
use trace::Scene;

#[derive(Default)]
struct Worker {
    input: Vec<f32>,
    pixels: Vec<u32>,
    scene: Scene,
}
thread_local! {static STATE:RefCell<Worker>=RefCell::new(Worker::default());}

#[unsafe(no_mangle)]
pub extern "C" fn prepare(len: usize) -> *mut f32 {
    STATE.with_borrow_mut(|w| {
        w.input.resize(len, 0.);
        w.input.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn load() {
    STATE.with_borrow_mut(|w| {
        w.scene = Scene::read(Reader(&w.input));
        w.input = Vec::new()
    })
}

#[inline]
fn byte(x: f32) -> u32 {
    // Preserve the low end, roll off the white light cards smoothly.
    let v = if x < 0.66 {
        x
    } else {
        0.66 + 0.34 * (x - 0.66) / (x - 0.32)
    };
    (v.max(0.).sqrt() * 255. + 0.5) as u32
}
#[unsafe(no_mangle)]
pub extern "C" fn draw(width: usize, top: usize, rows: usize, grid: usize) -> *const u32 {
    STATE.with_borrow_mut(|w| {
        let cam = Camera::read(Reader(&w.input));
        let count = width * rows;
        w.pixels.resize(count * 2, 0);
        let step = 1. / grid as f32;
        let samples = grid * grid;
        for j in 0..rows {
            for i in 0..width {
                let mut sum = BLACK;
                let mut hits = 0;
                let mut id = 0;
                for k in 0..samples {
                    let x = i as f32 + ((k % grid) as f32 + 0.5) * step;
                    let y = (top + j) as f32 + ((k / grid) as f32 + 0.5) * step;
                    if let Some((color, part)) = cam.trace(&w.scene, x, y, cam.quality >= 2) {
                        sum = sum + color.min(WHITE * 3.5);
                        hits += 1;
                        id = part + 1;
                    }
                }
                let idx = j * width + i;
                w.pixels[idx] = if hits == 0 {
                    0
                } else {
                    let col = sum * (1. / hits as f32);
                    let alpha = ((hits * 255 + samples / 2) / samples) as u32;
                    byte(col.0) | (byte(col.1) << 8) | (byte(col.2) << 16) | (alpha << 24)
                };
                w.pixels[count + idx] = id as u32;
            }
        }
        w.pixels.as_ptr()
    })
}
