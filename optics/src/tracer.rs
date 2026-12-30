//! Small CPU-only WebAssembly interface. The editable design lives in TypeScript.
//! Angles on this boundary are in degrees. Geometry uses a right-handed Y-up basis.

use crate::orientation;
use glam::Vec3;
use pleochroma::{
    color::metrics::{FinishedStone, evaluate_gem_optical_metrics_finished},
    geometry::{GpuFacetPlane, StoneGeometry},
    optics::{
        GemMaterial,
        fluorescence::Fluorescence,
        materials::OpticalCharacter,
        raytracer::{
            EnvironmentSource, Estimator, FacetFinish, LightingPreset, Ray, build_plane_soa,
            pixel_rotations, sample_draws,
            surface::SurfaceScene,
            transport::{PreparedMaterial, trace_spectral_ray_prepared},
            xyz_to_srgb_gamma,
        },
    },
    render_setup::absorption_path_scale_for,
    simd::PlanesSoA32,
};
use serde::Deserialize;
use serde_json::json;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn catalog() -> String {
    let stones: Vec<_> = GemMaterial::built_in()
        .iter()
        .map(|m| {
            let class = match m.optical_character {
                OpticalCharacter::Isotropic => "Isotropic",
                OpticalCharacter::UniaxialPositive | OpticalCharacter::UniaxialNegative => {
                    "Uniaxial"
                }
                OpticalCharacter::BiaxialPositive | OpticalCharacter::BiaxialNegative => "Biaxial",
            };
            let (g,a)=orientation::defaults(m);
            json!({"name":m.name,"kind":class,"ri":m.dispersion.n_d(),"delta":m.birefringence_delta,
               "dispersion":m.dispersion.delta_b_g(),"axis":m.c_axis.to_array(),"orientation":orientation::coordinates(g,a)})
        })
        .collect();
    let lights: Vec<_> = LightingPreset::ALL
        .iter()
        .filter(|p| !p.is_uv_lamp())
        .map(|p| p.label())
        .collect();
    json!({"materials":stones,"lights":lights}).to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Setup {
    // The studio material is a scalar approximation. A named preset uses its own dispersion
    // and absorption spectra, and never infers birefringence from an RGB swatch.
    preset: String,
    ri: f32,
    dispersion: f32,
    absorption: [f32; 3],
    width_mm: f32,
    model_width: f32,
    strength: f32,
    orientation: Option<[f64; 3]>,
    lighting: String,
    exposure: f32,
    light_yaw: f32,
    light_pitch: f32,
    shadow: f32,
    bounces: u32,
}

fn make_material(s: &Setup) -> Result<GemMaterial, String> {
    let mut m = if s.preset.is_empty() {
        // Studio stores B-G dispersion, new_custom takes F-C. Use the ratio for
        // the same two-term Cauchy model the custom material actually fits.
        let diff = |lo: f32, hi: f32| lo.powi(-2) - hi.powi(-2);
        let fc = s.dispersion * diff(486.1, 656.3) / diff(430.8, 686.7);
        GemMaterial::new_custom("Studio", s.ri, fc, 0., s.absorption)
    } else {
        GemMaterial::built_in()
            .iter()
            .find(|v| v.name == s.preset)
            .ok_or_else(|| "Unknown Pleochroma material.".to_owned())?
            .clone()
    };
    if let Some(angles) = s.orientation
        && !matches!(m.optical_character, OpticalCharacter::Isotropic)
    {
        let (gamma, alpha) = orientation::axes(angles);
        m.c_axis = gamma.as_vec3();
        if orientation::biaxial(&m) {
            m.alpha_axis = Some(alpha.as_vec3());
        }
    }
    if !(s.width_mm > 0. && s.model_width > 0. && (0.0..=10.0).contains(&s.strength)) {
        return Err("Invalid stone size or absorption.".to_owned());
    }
    let scale =
        absorption_path_scale_for(m.absorption_unit, s.width_mm, Some(s.model_width.into()))
            .ok_or("The absorption scale could not be calculated.")?;
    m.absorption_path_scale = scale * s.strength;
    m.validate().map_err(|e| e.to_string())?;
    Ok(m)
}

#[wasm_bindgen]
pub struct SpectralStone {
    planes: Vec<GpuFacetPlane>,
    finishes: Vec<FacetFinish>,
    soa: PlanesSoA32,
    material: GemMaterial,
    light: EnvironmentSource<'static>,
    bounces: u32,
    sums: Vec<[f32; 4]>,
    side: usize,
    origin: Vec3,
    right: Vec3,
    down: Vec3,
    direction: Vec3,
    eye: f32,
}

#[wasm_bindgen]
impl SpectralStone {
    #[wasm_bindgen(constructor)]
    pub fn new(
        geometry: &[f32],
        settings: &str,
        camera: &[f32],
        side: usize,
    ) -> Result<SpectralStone, String> {
        if !(20..=7680).contains(&geometry.len())
            || !geometry.len().is_multiple_of(5)
            || camera.len() != 13
            || side > 1536
            || !geometry.iter().chain(camera).all(|x| x.is_finite())
        {
            return Err("Invalid spectral scene.".into());
        }
        let s: Setup = serde_json::from_str(settings).map_err(|e| e.to_string())?;
        let material = make_material(&s)?;
        let mut planes = Vec::new();
        let mut finishes = Vec::new();
        for f in geometry.as_chunks::<5>().0 {
            let n = Vec3::from_slice(f);
            if f[3] >= 0. || (n.length() - 1.).abs() > 0.001 {
                return Err("The stone has a degenerate facet.".into());
            }
            planes.push(GpuFacetPlane::new(n, f[3]));
            finishes.push(if f[4] > 0. {
                FacetFinish::Frosted
            } else {
                FacetFinish::Polished
            });
        }
        let soa = build_plane_soa(&planes);
        let lighting = LightingPreset::ALL
            .into_iter()
            .find(|p| p.label() == s.lighting)
            .ok_or("Unknown Pleochroma light.")?;
        let light = lighting
            .studio(
                2.0_f32.powf(s.exposure),
                s.light_yaw.to_radians(),
                s.light_pitch.to_radians(),
            )
            .with_head_shadow(s.shadow);
        let at = |i: usize| Vec3::from_slice(&camera[i..]);
        Ok(Self {
            planes,
            finishes,
            soa,
            material,
            light,
            bounces: s.bounces.clamp(1, 64),
            side,
            origin: at(0),
            right: at(3),
            down: at(6),
            direction: at(9),
            eye: camera[12],
            sums: vec![[0.; 4]; side * side],
        })
    }

    pub fn measure(&self, yaw: f32, pitch: f32) -> Result<String, String> {
        let geom = StoneGeometry::planes_only(&self.planes);
        let result = evaluate_gem_optical_metrics_finished(
            FinishedStone::new(geom, &self.finishes),
            &self.material,
            yaw.to_radians(),
            pitch.to_radians(),
            self.light,
        );
        if !result.measured || !result.fire_and_scintillation_measured {
            return Err("No measurable optical result.".into());
        }
        let aset = result.aset.map(|z| {
            [
                z.red_pct,
                z.green_pct,
                z.blue_pct,
                z.leak_pct,
                z.lost_pct,
                z.contrast,
            ]
        });
        Ok(
            json!({"brilliance":result.brilliance_pct,"fire":result.fire_index,
           "scintillation":result.scintillation_pct,"window":result.windowing_pct,
           "extinction":result.extinction_pct,"doubling":result.doubling_arcmin,"aset":aset})
            .to_string(),
        )
    }

    /// Each worker owns disjoint scanlines. The sample index is absolute, so splitting work
    /// into batches or using a different number of workers does not change the picture.
    pub fn render(
        &mut self,
        start: usize,
        rows: usize,
        sample: u32,
        batch: u32,
    ) -> Result<Vec<u8>, String> {
        if self.side == 0
            || start > self.side
            || rows > self.side - start
            || !(1..=32).contains(&batch)
            || sample > 8192
        {
            return Err("Invalid spectral render stripe.".into());
        }
        let geom = StoneGeometry::planes_only(&self.planes);
        // Collect transmitted radiance at each partial Fresnel event. Pleochroma
        // falls back to its branching estimator for incompatible light rigs.
        let prepared =
            PreparedMaterial::new(&self.material).with_estimator(Estimator::ExitCollection);
        let fluorescence = Fluorescence::none();
        let size = self.side as f32;
        let mut out = Vec::with_capacity(rows * self.side * 4);
        for i in start * self.side..(start + rows) * self.side {
            let x = (i % self.side) as f32 + 0.5;
            let y = (i / self.side) as f32 + 0.5;
            let rotations = pixel_rotations(i as u32);
            let sum = &mut self.sums[i];
            for j in sample..sample + batch {
                let draw = sample_draws(i as u32, j, &rotations);
                let delta = self.right * ((x + draw.jitter_x) / size - 0.5)
                    + self.down * ((y + draw.jitter_y) / size - 0.5);
                let ray = if self.eye > 0. {
                    Ray {
                        origin: self.origin,
                        dir: (self.direction * self.eye + delta).normalize(),
                    }
                } else {
                    Ray {
                        origin: self.origin + delta,
                        dir: self.direction,
                    }
                };
                let mut first = None;
                let xyz = trace_spectral_ray_prepared(
                    ray,
                    geom,
                    &self.soa,
                    &self.finishes,
                    &prepared,
                    fluorescence,
                    self.bounces,
                    self.light,
                    draw.seed,
                    draw.hero_rand,
                    Some(&mut first),
                    SurfaceScene::IDEAL,
                );
                if first.is_some() && xyz.is_finite() {
                    sum[0] += xyz.x;
                    sum[1] += xyz.y;
                    sum[2] += xyz.z;
                    sum[3] += 1.;
                }
            }
            let mut rgba = [0u8; 4];
            if sum[3] > 0. {
                rgba = xyz_to_srgb_gamma(Vec3::from_slice(sum) / sum[3]);
                rgba[3] = (255. * sum[3] / (sample + batch) as f32)
                    .round()
                    .clamp(0., 255.) as u8;
            }
            out.extend_from_slice(&rgba);
        }
        Ok(out)
    }
}
