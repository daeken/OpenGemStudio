//! Area lights and flags in a camera-relative studio. All colors here are linear.
//! A gem ray keeps travelling inside its own convex cut until it exits. Its
//! exit ray can see the metal, other stones and the lighting environment.
use crate::math::*;
use crate::trace::{Hit, Scene, Surface};

#[inline]
fn soften(x: f32) -> f32 {
    let k = x.clamp(0., 1.);
    k * k * (3. - 2. * k)
}
#[inline]
fn strip(x: f32, center: f32, radius: f32, edge: f32) -> f32 {
    soften((radius + edge - (x - center).abs()) / (2. * edge))
}

#[inline]
fn environment(d: V, blur: f32, gem: bool) -> V {
    let V(x, y, z) = d;
    let horizon = y + 0.19 * x + 0.08 * z;
    let slope = x - 0.32 * y;
    let floor = soften(-horizon * 1.85);
    let ceiling = soften(y * 1.35);
    let edge = 0.028 + blur * 0.25;
    let mut light = 0.32 + 0.54 * floor + 0.62 * ceiling;
    // A large white sweep, a dark horizon, and two black cards.
    light *= 1. - 0.91 * strip(horizon, -0.13, 0.12, edge + 0.016);
    light *= 1. - 0.96 * strip(slope, 0.58, 0.114, edge) * strip(y, 0.1, 0.69, edge);
    light *= 1. - 0.88 * strip(slope, -0.65, 0.095, edge) * strip(y, 0.1, 0.85, edge);
    let rim = strip(slope, -0.883, 0.115, edge) * strip(y, 0.12, 0.68, 0.04 + blur * 0.22);
    let key = strip(horizon, 0.71, 0.17, 0.048 + blur * 0.26) * strip(x, -0.26, 0.68, edge);
    let card = strip(slope, 0.265, 0.13, edge) * strip(y, 0.12, 0.55, 0.045 + blur * 0.2);
    let bar = strip(horizon, -0.59, 0.054, edge) * strip(x, 0.08, 0.68, edge);
    light += rim * 2.38 + key * 2.75 + card * 1.9 + bar * 1.53;
    if gem {
        // Light wells and viewer aperture give facets contrast even in pale stones.
        let camera = soften((z - 0.93) * 28.);
        light *= 1. - 0.94 * camera;
        light *= 1. - 0.83 * strip(z, -0.25, 0.37, 0.04) * strip(x, -0.33, 0.67, 0.02);
        light += strip(x + y * 0.31, -0.18, 0.055, 0.018) * strip(y, 0.6, 0.51, 0.025) * 2.2;
    }
    let color = V(1. + 0.024 * floor, 1., 1.025 + 0.027 * y);
    color * (light * (1. - 0.26 * blur) + 0.24 * blur)
}

pub struct Camera {
    pub basis: Axes,
    pub center: V,
    pub step: f32,
    pub focal: f32,
    pub depth: f32,
    pub x: f32,
    pub y: f32,
    pub hide: usize,
    pub mode: usize,
    pub quality: usize,
    pub exposure: f32,
    pub sin: f32,
    pub cos: f32,
}
impl Camera {
    pub fn read(mut r: Reader) -> Camera {
        Camera {
            basis: r.axes(),
            center: r.triple(),
            step: r.f(),
            focal: r.f(),
            depth: r.f(),
            x: r.f(),
            y: r.f(),
            hide: r.index(),
            mode: r.index(),
            quality: r.index(),
            exposure: r.f(),
            sin: r.f(),
            cos: r.f(),
        }
    }
    #[inline]
    fn env(&self, ray: V, blur: f32, gem: bool) -> V {
        let V(x, y, z) = self.basis.local(ray);
        environment(
            V(x * self.cos - y * self.sin, x * self.sin + y * self.cos, z),
            blur,
            gem,
        )
    }
    #[inline]
    fn primary(&self, x: f32, y: f32) -> Ray {
        let offset =
            self.basis.x * ((x - self.x) * self.step) + self.basis.y * ((self.y - y) * self.step);
        if self.focal > 0. {
            Ray::new(
                self.center + self.basis.z * self.focal,
                (offset - self.basis.z * self.focal).unit(),
            )
        } else {
            Ray::new(
                self.center + self.basis.z * self.depth + offset,
                -self.basis.z,
            )
        }
    }
    pub fn trace(&self, s: &Scene, x: f32, y: f32, glass: bool) -> Option<(V, usize)> {
        let ray = self.primary(x, y);
        let h = s.cast(ray, self.hide, usize::MAX)?;
        let mat = s.paint(h.part);
        if self.mode == 1 {
            let n = self.basis.local(if mat.kind == 0 { h.n } else { h.smooth });
            let v = (0.35 + 0.47 * n.2 + 0.32 * n.1 - 0.13 * n.0).max(0.12);
            let color = if mat.kind == 0 {
                V(0.22, 0.63, 0.69)
            } else {
                V(0.84, 0.84, 0.85)
            };
            return Some((color * v, h.part));
        }
        let col = if mat.kind == 0 {
            self.gem(s, h, ray.d, mat, glass)
        } else {
            self.metal(s, h, ray.d, mat, if self.quality > 0 { 2 } else { 0 })
        };
        Some((col * self.exposure, h.part))
    }
    fn metal(&self, s: &Scene, h: Hit, d: V, m: &Surface, depth: u8) -> V {
        let mut n = h.smooth;
        let mut blur = 0.;
        if m.kind == 2 {
            blur = 0.84
        } else if m.kind == 3 {
            let V(x, y, z) = h.point;
            let a = (x * 10. + y * 7. + z * 5.).sin();
            let b = (z * 9. - y * 4. + a * 1.3).sin();
            let c = (x * 11. - y * 6. + b * 1.8).cos();
            n = (n + V(a, b, c) * 0.116).unit();
            blur = 0.21;
        }
        let face = if d.dot(h.n) < 0. { h.n } else { -h.n };
        if n.dot(face) < 0. {
            n = -n
        }
        let mut r = d.reflect(n);
        if r.dot(face) < 0. {
            r = d.reflect(face)
        }
        let reflected = self.env(r, blur, false);
        let mut incoming = reflected;
        if depth > 0 {
            let ray = Ray::new(h.point + face * 0.00027, r);
            if let Some(hit) = s.cast(ray, self.hide, usize::MAX) {
                let mat = s.paint(hit.part);
                let secondary = if mat.kind == 0 {
                    if depth == 2 {
                        self.gem(s, hit, r, mat, false)
                    } else {
                        mat.color * 0.45
                    }
                } else {
                    self.metal(s, hit, r, mat, depth - 1)
                };
                incoming = secondary * (0.76 - 0.36 * blur) + reflected * (0.032 + 0.29 * blur)
            }
        }
        let fresnel = (1. - n.dot(d).abs().min(1.)).powi(5);
        let tint = m.color + (WHITE - m.color) * (fresnel * 0.88);
        let fill = 0.036 + 0.026 * n.dot(self.basis.y);
        tint * (incoming + WHITE * fill)
    }
    fn transmitted(&self, s: &Scene, h: Hit, d: V, m: &Surface, ri: f32) -> V {
        let n = if h.n.dot(d) < 0. { h.n } else { -h.n };
        let ca = (-d.dot(n)).clamp(0., 1.);
        let r = 1. / ri;
        let ct = (1. - r * r * (1. - ca * ca)).sqrt();
        let mut v = (d * r + n * (r * ca - ct)).unit();
        let mut p = h.point;
        let mut path = 0.;
        let mut light = 0.055;
        let mut col = BLACK;
        let scale = s.scale(h.part);
        for _ in 0..if self.quality == 0 { 6 } else { 18 } {
            let Some((hit, t)) = s.inside(Ray::new(p, v), h.part) else {
                break;
            };
            path += t;
            let normal = hit.n;
            let cosine = v.dot(normal).clamp(0., 1.);
            let k = 1. - ri * ri * (1. - cosine * cosine);
            p = hit.point;
            if k > 0. {
                let out = (v * ri + normal * (k.sqrt() - ri * cosine)).unit();
                col = self.env(out, 0., true);
                if self.quality > 0 {
                    let ray = Ray::new(p + normal * 0.00023, out);
                    if let Some(behind) = s.cast(ray, self.hide, h.part) {
                        let mat = s.paint(behind.part);
                        if mat.kind != 0 {
                            col = self.metal(s, behind, out, mat, 0) * 0.72;
                        } else {
                            col = col * mat.color * 0.7
                        }
                    }
                }
                light = 0.012;
                break;
            }
            v = v.reflect(normal);
        }
        let absorption = (m.absorption * (path / scale).clamp(0.27, 6.)).exp();
        let milky = (1. - m.clarity) * 0.5;
        (col * (1.02 - milky) + WHITE * (light + milky)) * absorption
    }
    fn gem(&self, s: &Scene, h: Hit, d: V, m: &Surface, dispersion: bool) -> V {
        let base = ((m.ri - 1.) / (m.ri + 1.)).powi(2);
        let f = base + (1. - base) * (1. - d.dot(h.n).abs().min(1.)).powi(5);
        let reflection = self.env(d.reflect(h.n), 0., true);
        let mut v = self.transmitted(s, h, d, m, m.ri);
        if dispersion && m.dispersion > 0.001 {
            v.0 = self.transmitted(s, h, d, m, m.ri - 0.4 * m.dispersion).0;
            v.2 = self.transmitted(s, h, d, m, m.ri + 0.6 * m.dispersion).2;
        }
        v * (1. - f) + reflection * f
    }
}
