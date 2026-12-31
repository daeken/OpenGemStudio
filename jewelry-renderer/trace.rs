//! Two-level BVH. A necklace may use hundreds of placements of one small link.
use crate::math::*;

#[derive(Default, Clone, Copy)]
struct Node {
    bounds: Aabb,
    start: u32,
    end: u32,
    split: i32,
}
#[derive(Default)]
struct Tree {
    nodes: Vec<Node>,
    items: Vec<u32>,
}
impl Tree {
    fn build(boxes: &[Aabb], leaf: usize) -> Tree {
        let mut t = Tree {
            nodes: Vec::new(),
            items: (0..boxes.len() as u32).collect(),
        };
        t.subdivide(boxes, 0, boxes.len(), leaf);
        t
    }
    fn subdivide(&mut self, boxes: &[Aabb], start: usize, end: usize, leaf: usize) -> u32 {
        let mut bounds = Aabb::default();
        let mut points = Aabb::default();
        let items = &mut self.items[start..end];
        for &i in items.iter() {
            let b = boxes[i as usize];
            bounds = bounds.include(b);
            points = points.grow(b.center());
        }
        // Small pad covers local/world transform rounding and flat triangles.
        bounds.0 = bounds.0 - WHITE * 0.00002;
        bounds.1 = bounds.1 + WHITE * 0.00002;
        let index = self.nodes.len();
        self.nodes.push(Node {
            bounds,
            start: start as u32,
            end: end as u32,
            split: -1,
        });
        if items.len() > leaf {
            let d = points.size();
            let k = if d.0 > d.1 && d.0 > d.2 {
                0
            } else if d.1 > d.2 {
                1
            } else {
                2
            };
            let mid = items.len() / 2;
            items.select_nth_unstable_by(mid, |a, b| {
                boxes[*a as usize]
                    .center()
                    .get(k)
                    .total_cmp(&boxes[*b as usize].center().get(k))
            });
            let a = self.subdivide(boxes, start, start + mid, leaf);
            let b = self.subdivide(boxes, start + mid, end, leaf);
            self.nodes[index] = Node {
                bounds,
                start: a,
                end: b,
                split: k as i32,
            }
        }
        index as u32
    }
    #[inline(always)]
    fn visit(&self, ray: Ray, mut far: f32, mut test: impl FnMut(usize, f32) -> f32) {
        let mut stack = [0u32; 32];
        let mut sp = 1;
        while sp > 0 {
            sp -= 1;
            let n = self.nodes[stack[sp] as usize];
            if !n.bounds.hit(ray, far) {
                continue;
            }
            if n.split < 0 {
                for &i in &self.items[n.start as usize..n.end as usize] {
                    far = test(i as usize, far)
                }
            } else {
                let (a, b) = if ray.d.get(n.split as usize) < 0. {
                    (n.start, n.end)
                } else {
                    (n.end, n.start)
                };
                stack[sp] = a;
                stack[sp + 1] = b;
                sp += 2;
            }
        }
    }
}

struct Triangle {
    a: V,
    e: V,
    f: V,
    n: V,
    base: V,
    du: V,
    dv: V,
}
struct Mesh {
    faces: Vec<Triangle>,
    tree: Tree,
    scale: f32,
}
impl Mesh {
    fn read(reader: &mut Reader) -> Self {
        let n = reader.index();
        let t = reader.index();
        let smooth = reader.index() > 0;
        let vs: Vec<V> = (0..n).map(|_| reader.triple()).collect();
        let normals: Vec<V> = (0..if smooth { n } else { 0 })
            .map(|_| reader.triple())
            .collect();
        let mut boxes = Vec::with_capacity(t);
        let mut faces = Vec::with_capacity(t);
        for _ in 0..t {
            let (i, j, k) = (reader.index(), reader.index(), reader.index());
            let (a, b, c) = (vs[i], vs[j], vs[k]);
            let (e, f) = (b - a, c - a);
            let n = e.cross(f).unit();
            let (base, du, dv) = if smooth {
                (normals[i], normals[j] - normals[i], normals[k] - normals[i])
            } else {
                (n, BLACK, BLACK)
            };
            faces.push(Triangle {
                a,
                e,
                f,
                n,
                base,
                du,
                dv,
            });
            boxes.push(Aabb::default().grow(a).grow(b).grow(c));
        }
        let tree = Tree::build(&boxes, 5);
        let scale = tree.nodes[0].bounds.size().0.max(0.01);
        Self { tree, faces, scale }
    }
    #[inline]
    fn cast(&self, ray: Ray, limit: f32, eps: f32, inside: bool) -> Option<(f32, V, V, V)> {
        let mut contact = None;
        self.tree.visit(ray, limit, |i, far| {
            let t = &self.faces[i];
            let p = ray.d.cross(t.f);
            let det = t.e.dot(p);
            if (inside && det >= 0.) || det.abs() < 1e-13 {
                return far;
            }
            let a = ray.p - t.a;
            let inv = 1. / det;
            let u = a.dot(p) * inv;
            if !(-0.000002..=1.000002).contains(&u) {
                return far;
            }
            let q = a.cross(t.e);
            let v = ray.d.dot(q) * inv;
            if v < -0.000002 || u + v > 1.000002 {
                return far;
            }
            let d = t.f.dot(q) * inv;
            if d <= eps || d >= far {
                return far;
            }
            contact = Some((
                d,
                t.n,
                (t.base + t.du * u + t.dv * v).unit(),
                t.a + t.e * u + t.f * v,
            ));
            d
        });
        contact
    }
}

pub struct Surface {
    pub color: V,
    pub kind: usize,
    pub ri: f32,
    pub dispersion: f32,
    pub absorption: V,
    pub clarity: f32,
}
struct Instance {
    mesh: usize,
    paint: usize,
    origin: V,
    basis: Axes,
}
#[derive(Default)]
pub struct Scene {
    meshes: Vec<Mesh>,
    instances: Vec<Instance>,
    materials: Vec<Surface>,
    tree: Tree,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub part: usize,
    pub point: V,
    pub n: V,
    pub smooth: V,
}
impl Scene {
    pub fn read(mut r: Reader) -> Self {
        let mut materials = Vec::new();
        for _ in 0..r.index() {
            let color = r.triple();
            let kind = r.index();
            let ri = r.f();
            let dispersion = r.f();
            let density = r.f();
            let clarity = r.f() * 0.01;
            let absorption = color.max(WHITE * 0.003).log() * (density * 1.62);
            materials.push(Surface {
                color: color * color,
                kind,
                ri,
                dispersion,
                absorption,
                clarity,
            });
        }
        let meshes = (0..r.index()).map(|_| Mesh::read(&mut r)).collect();
        let mut instances = Vec::new();
        let mut boxes = Vec::new();
        for _ in 0..r.index() {
            instances.push(Instance {
                mesh: r.index(),
                paint: r.index(),
                origin: r.triple(),
                basis: r.axes(),
            });
            boxes.push(Aabb(r.triple(), r.triple()));
        }
        Scene {
            meshes,
            materials,
            instances,
            tree: Tree::build(&boxes, 2),
        }
    }
    pub fn paint(&self, part: usize) -> &Surface {
        &self.materials[self.instances[part].paint]
    }
    pub fn scale(&self, part: usize) -> f32 {
        self.meshes[self.instances[part].mesh].scale
    }
    #[inline]
    fn intersect(
        &self,
        ray: Ray,
        i: usize,
        far: f32,
        eps: f32,
        inside: bool,
    ) -> Option<(Hit, f32)> {
        let o = &self.instances[i];
        let m = &self.meshes[o.mesh];
        let r = Ray::new(o.basis.local(ray.p - o.origin), o.basis.local(ray.d));
        let (t, n, smooth, local) = m.cast(r, far, eps, inside)?;
        Some((
            Hit {
                part: i,
                // Reconstruct on the triangle to avoid cancellation when zoomed into a long chain.
                point: o.origin + o.basis.world(local),
                n: o.basis.world(n),
                smooth: o.basis.world(smooth),
            },
            t,
        ))
    }
    pub fn inside(&self, ray: Ray, part: usize) -> Option<(Hit, f32)> {
        self.intersect(ray, part, 1e6, 0.000015, true)
    }
    pub fn cast(&self, ray: Ray, hide: usize, exclude: usize) -> Option<Hit> {
        let mut hit = None;
        self.tree.visit(ray, 1e6, |i, far| {
            if exclude == i || (hide != 0 && ((hide == 1) == (self.paint(i).kind == 0))) {
                return far;
            }
            if let Some((h, d)) = self.intersect(ray, i, far, 0.0001, false) {
                hit = Some(h);
                d
            } else {
                far
            }
        });
        hit
    }
}
