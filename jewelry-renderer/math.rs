use std::ops::{Add, Mul, Neg, Sub};

#[derive(Clone, Copy, Debug, Default)]
pub struct V(pub f32, pub f32, pub f32);
pub const BLACK: V = V(0., 0., 0.);
pub const WHITE: V = V(1., 1., 1.);
impl Add for V {
    type Output = V;
    #[inline]
    fn add(self, r: V) -> V {
        V(self.0 + r.0, self.1 + r.1, self.2 + r.2)
    }
}
impl Sub for V {
    type Output = V;
    #[inline]
    fn sub(self, r: V) -> V {
        V(self.0 - r.0, self.1 - r.1, self.2 - r.2)
    }
}
impl Neg for V {
    type Output = V;
    #[inline]
    fn neg(self) -> V {
        V(-self.0, -self.1, -self.2)
    }
}
impl Mul<f32> for V {
    type Output = V;
    #[inline]
    fn mul(self, r: f32) -> V {
        V(self.0 * r, self.1 * r, self.2 * r)
    }
}
impl Mul for V {
    type Output = V;
    #[inline]
    fn mul(self, r: V) -> V {
        V(self.0 * r.0, self.1 * r.1, self.2 * r.2)
    }
}
impl V {
    #[inline]
    pub fn dot(self, r: V) -> f32 {
        self.0 * r.0 + self.1 * r.1 + self.2 * r.2
    }
    #[inline]
    pub fn cross(self, r: V) -> V {
        V(
            self.1 * r.2 - self.2 * r.1,
            self.2 * r.0 - self.0 * r.2,
            self.0 * r.1 - self.1 * r.0,
        )
    }
    #[inline]
    pub fn unit(self) -> V {
        self * (1. / self.dot(self).max(1e-30).sqrt())
    }
    #[inline]
    pub fn get(self, k: usize) -> f32 {
        match k {
            0 => self.0,
            1 => self.1,
            _ => self.2,
        }
    }
    #[inline]
    pub fn max(self, r: V) -> V {
        V(self.0.max(r.0), self.1.max(r.1), self.2.max(r.2))
    }
    #[inline]
    pub fn min(self, r: V) -> V {
        V(self.0.min(r.0), self.1.min(r.1), self.2.min(r.2))
    }
    #[inline]
    pub fn exp(self) -> V {
        V(self.0.exp(), self.1.exp(), self.2.exp())
    }
    #[inline]
    pub fn log(self) -> V {
        V(self.0.ln(), self.1.ln(), self.2.ln())
    }
    #[inline]
    pub fn reflect(self, n: V) -> V {
        self - n * (2. * self.dot(n))
    }
}
#[derive(Clone, Copy)]
pub struct Axes {
    pub x: V,
    pub y: V,
    pub z: V,
}
impl Axes {
    #[inline]
    pub fn local(self, d: V) -> V {
        V(self.x.dot(d), self.y.dot(d), self.z.dot(d))
    }
    #[inline]
    pub fn world(self, d: V) -> V {
        self.x * d.0 + self.y * d.1 + self.z * d.2
    }
}

pub struct Reader<'a>(pub &'a [f32]);
impl Reader<'_> {
    pub fn f(&mut self) -> f32 {
        let x = self.0[0];
        self.0 = &self.0[1..];
        x
    }
    pub fn index(&mut self) -> usize {
        self.f() as usize
    }
    pub fn triple(&mut self) -> V {
        V(self.f(), self.f(), self.f())
    }
    pub fn axes(&mut self) -> Axes {
        Axes {
            x: self.triple(),
            y: self.triple(),
            z: self.triple(),
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Ray {
    pub p: V,
    pub d: V,
    pub inv: V,
}
impl Ray {
    #[inline]
    pub fn new(p: V, d: V) -> Ray {
        #[inline]
        fn safe(x: f32) -> f32 {
            if x.abs() < 1e-16 {
                1e16f32.copysign(x)
            } else {
                1. / x
            }
        }
        Ray {
            p,
            d,
            inv: V(safe(d.0), safe(d.1), safe(d.2)),
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Aabb(pub V, pub V);
impl Default for Aabb {
    fn default() -> Self {
        Self(WHITE * 1e30, WHITE * (-1e30))
    }
}
impl Aabb {
    #[inline]
    pub fn include(self, r: Aabb) -> Self {
        Self(self.0.min(r.0), self.1.max(r.1))
    }
    #[inline]
    pub fn grow(self, v: V) -> Self {
        Self(self.0.min(v), self.1.max(v))
    }
    #[inline]
    pub fn center(self) -> V {
        (self.0 + self.1) * 0.5
    }
    #[inline]
    pub fn size(self) -> V {
        self.1 - self.0
    }
    #[inline]
    pub fn hit(self, r: Ray, far: f32) -> bool {
        let t0 = (self.0 - r.p) * r.inv;
        let t1 = (self.1 - r.p) * r.inv;
        let a = t0.min(t1);
        let b = t0.max(t1);
        let near = a.0.max(a.1).max(a.2).max(0.);
        let last = b.0.min(b.1).min(b.2).min(far);
        near <= last
    }
}
