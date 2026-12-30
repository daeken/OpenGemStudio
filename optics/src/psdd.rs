//! Pleochroma Suite Design Document interchange. Pleochroma solves its own
//! constraints. The result crosses the browser boundary as editable plane cuts.
use crate::orientation;
use glam::DVec3;
use pleochroma::optics::{
    GemMaterial, birefringence::alpha_axis_from_turn, materials::OpticalCharacter,
};
use pleochroma_cut_core::crystal_axis::{CrystalAxis, CrystalOrientation};
use pleochroma_cut_core::{native::design_from_file, preform::PreformShape};
use pleochroma_formats::native::{
    MaterialTable, NativeMeetConstraint, NativePreformShape, PreformTable, TierTable,
    design::{self, DesignFile, DesignMetadata, RenderEffectsTable, ScheduleTable},
};
use serde::Deserialize;
use serde_json::json;
use wasm_bindgen::prelude::*;

// (x,y,z) in a PSDD maps to (z,-x,y) in the design and to (z,y,x)
// in the renderer. Swap both principal axes, including the implicit alpha
// direction, before measuring roll in the destination basis.
fn swap(v: DVec3) -> DVec3 {
    DVec3::new(v.z, v.y, v.x)
}

fn studio_angles(m: &GemMaterial, effects: Option<&RenderEffectsTable>) -> Option<[f64; 3]> {
    if matches!(m.optical_character, OpticalCharacter::Isotropic) {
        return None;
    }
    let (gamma, alpha) = if let Some(e) = effects.filter(|e| e.c_axis_override_enabled) {
        let o = CrystalOrientation::from_angles(
            e.c_axis_tilt_deg,
            e.c_axis_azimuth_deg,
            orientation::biaxial(m).then_some(e.c_axis_second_azimuth_deg.unwrap_or(0.)),
        );
        (o.axis.direction(), o.alpha().map(|v| v.as_dvec3()))
    } else {
        orientation::defaults(m)
    };
    Some(orientation::coordinates(swap(gamma), alpha.map(swap)))
}

fn file_axes(m: &GemMaterial, angles: Option<[f64; 3]>) -> RenderEffectsTable {
    if matches!(m.optical_character, OpticalCharacter::Isotropic) {
        return RenderEffectsTable::default();
    }
    let (gamma, alpha) = if let Some(a) = angles {
        let (g, v) = orientation::axes(a);
        (g, orientation::biaxial(m).then_some(v))
    } else {
        orientation::defaults(m)
    };
    let axis = CrystalAxis::from_direction(swap(gamma));
    let g = axis.direction();
    let turn = alpha
        .map(|a| orientation::turn(g, alpha_axis_from_turn(g.as_vec3(), 0.).as_dvec3(), swap(a)));
    RenderEffectsTable {
        c_axis_override_enabled: true,
        c_axis_tilt_deg: axis.tilt_deg(),
        c_axis_azimuth_deg: axis.azimuth_deg(),
        c_axis_second_azimuth_deg: turn,
        ..Default::default()
    }
}

#[wasm_bindgen]
pub fn decode_psdd(bytes: &[u8]) -> Result<String, String> {
    if bytes.len() > 8_000_000 {
        return Err("This design exceeds the 8 MB file limit.".into());
    }
    let raw = std::str::from_utf8(bytes).map_err(|_| "Choose a UTF-8 .psdd document.")?;
    let file =
        design::parse_structure(raw.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    if !file.concave_tiers.is_empty() {
        return Err(
            "This PSDD contains curved tool cuts. A flat-facet import would change the shape."
                .into(),
        );
    }
    let gear = file.schedule.gear_teeth.unsigned_abs();
    let count = file
        .tiers
        .iter()
        .map(|t| t.indices.as_ref().map_or(1, |v| v.len().max(1)))
        .sum::<usize>();
    if !(3..=512).contains(&gear) || file.tiers.len() > 512 || count > 1536 {
        return Err("The gear or plane count exceeds the studio limits.".into());
    }
    match &file.preform.shape {
        NativePreformShape::Planes { planes, .. } if planes.len() > 512 => {
            return Err("This preform has too many planes.".into());
        }
        NativePreformShape::Cylinder { sides } if *sides > 510 => {
            return Err("This preform has too many sides.".into());
        }
        _ => {}
    }
    let tiers = file.tiers.clone();
    let name = file.material.name.clone().unwrap_or_default();
    let material = GemMaterial::built_in().iter().find(|m| m.name == name);
    let disp = material.map_or(0., |m| m.dispersion.delta_b_g());
    let grid_frost = file
        .render_effects
        .as_ref()
        .is_some_and(|r| r.girdle_frosted);
    let mut notes: Vec<String> = Vec::new();
    if file.draft {
        notes.push("This PSDD was marked as a draft. Verify all meets before cutting.".into());
    }
    if file.history.is_some() || !file.attachments.is_empty() {
        notes.push("Attachments and edit history remain in the source PSDD.".into())
    }
    let preset = material.filter(|_| file.material.custom.is_none());
    let angles = preset.and_then(|m| studio_angles(m, file.render_effects.as_ref()));
    // Applied axis overrides and a frosted girdle are represented in the studio.
    // Test the remaining settings after clearing only what was carried across.
    let extra_effects = file.render_effects.clone().is_some_and(|mut fx| {
        fx.girdle_frosted = false;
        if angles.is_some() {
            fx.c_axis_override_enabled = false;
            fx.c_axis_azimuth_deg = 0.;
            fx.c_axis_tilt_deg = 0.;
            fx.c_axis_second_azimuth_deg = None;
        }
        !fx.is_empty()
    });
    if extra_effects
        || file.crystal_axis_plan.is_some()
        || file.material.custom.is_some()
        || file.material.body_color_override.is_some()
        || file.material.color_variant.is_some()
        || tiers
            .iter()
            .any(|t| t.surface.is_some() || !t.surface_facets.is_empty())
    {
        notes.push("Review material and surface settings. Extra PSDD optical effects and custom spectra stay in the source file.".into())
    }
    if tiers.iter().any(|t| {
        t.target.is_some()
            || !matches!(t.constraint, NativeMeetConstraint::ScaleReference { .. })
            || t.angle_relation.is_some()
            || t.cheater_offset_deg.is_some()
    }) {
        notes.push(
            "Meet constraints, angle relations and cheater settings were solved into fixed planes."
                .into(),
        )
    }
    let loaded = design_from_file(file).map_err(|e| e.to_string())?;
    let design = loaded.design;
    let solved = design
        .solve()
        .map_err(|e| format!("Pleochroma could not resolve this cutting sequence. {e}"))?;
    let schedule = design
        .try_to_asc_schedule_from_solved(&solved)
        .map_err(|e| e.to_string())?;
    let mut result = Vec::new();
    // In Pleochroma's editor, index zero lies on +X and the table is +Y.
    // Preserve tooth numbering by using (z,-x,y) in our design coordinates.
    let stock =
        if matches!(design.preform.shape, PreformShape::Block) && design.preform_y_offset == 0. {
            let p = &design.preform;
            Some([
                p.half_width * 2. * p.length_over_width,
                p.half_width * 2.,
                p.depth,
            ])
        } else {
            notes.push("The shaped or shifted preform is included as initial cuts.".into());
            for (n, d) in design.preform.planes_offset(design.preform_y_offset) {
                let a = (n.y.abs() / n.length()).clamp(0., 1.).acos().to_degrees();
                let index = n.z.atan2(n.x).to_degrees().rem_euclid(360.) * f64::from(gear) / 360.;
                result.push(
                    json!({"pavilion":n.y<=0.,"angle":a,"offset":d/n.length(),"indices":[index],
      "label":format!("R{}",result.len()+1),"note":"Preform","preform":true}),
                )
            }
            None
        };
    let reference = schedule.gear_reference_angle;
    for (tier, t) in schedule.tiers.iter().zip(&tiers) {
        let a = tier.angle_deg;
        let delta = reference + t.cheater_offset_deg.unwrap_or(0.) * f64::from(gear) / 360.;
        let indices = if tier.indices.is_empty() {
            vec![f64::from(gear) / 4.]
        } else {
            tier.indices.iter().map(|i| i + delta).collect()
        };
        let frosted = if t.frosted || (grid_frost && (a.abs() - 90.).abs() < 1e-7) {
            indices.clone()
        } else {
            t.frosted_facets.iter().map(|i| i + delta).collect()
        };
        result.push(
            json!({"pavilion":a.is_sign_negative(),"angle":a.abs(),"offset":tier.mast.abs(),
     "label":t.name,"indices":indices,"frosted":frosted,
     "note":t.note.as_deref().or(t.original_notes.as_deref()).unwrap_or(&tier.notes)}),
        )
    }
    let meta = loaded.metadata;
    let mut headers = schedule.headers;
    if headers.len() < 2 {
        headers.resize(2, String::new())
    }
    if !meta.title.is_empty() {
        headers[0] = meta.title
    }
    if !meta.designer.is_empty() {
        headers[1] = meta.designer
    }
    let mut footnotes = schedule.footnotes;
    if !meta.notes.is_empty() && !footnotes.contains(&meta.notes) {
        footnotes.push(meta.notes)
    }
    let credits = json!({"designer_info":meta.designer_info, "source_citation":meta.source_citation,
        "source_url":meta.source_url, "copyright":meta.copyright, "license":meta.license});
    notes.extend(loaded.load_notes);
    let ri = schedule.refractive_index;
    let material_name = if name.is_empty() {
        "Imported material"
    } else {
        &name
    };
    Ok(json!({"gear":gear,"symmetry":schedule.symmetry_order,"mirror":schedule.mirror,
     "ri":ri,"headers":headers,"footnotes":footnotes,"info":{"shape":meta.shape},"credits":credits,
     "tiers":result,"warnings":notes,"rough":stock,"diameter":design.girdle_diameter_mm,
     "sg":design.material.effective_specific_gravity(),"preset":preset.map(|m|m.name.as_str()),"orientation":angles,
     "render":{"name":material_name,"dispersion":disp,"color":[1,1,1],"density":1,"clarity":100,"lighting":"Random"}
 }).to_string())
}

#[derive(Deserialize)]
struct Input {
    rough: [f64; 3],
    gear: i32,
    diameter: f64,
    sg: f64,
    material: String,
    orientation: Option<[f64; 3]>,
    spectral: bool,
    ri: f64,
    symmetry: u32,
    mirror: bool,
    title: String,
    author: String,
    shape: String,
    #[serde(default)]
    credits: DesignMetadata,
    headers: Vec<String>,
    footnotes: Vec<String>,
    tiers: Vec<Cut>,
}
#[derive(Deserialize)]
struct Cut {
    label: String,
    side: String,
    angle: f64,
    offset: f64,
    indices: Vec<f64>,
    frosted: Vec<f64>,
    note: String,
}

#[wasm_bindgen]
pub fn encode_psdd(input: &str) -> Result<String, String> {
    let d: Input = serde_json::from_str(input).map_err(|e| e.to_string())?;
    let mut tiers = Vec::new();
    for (k, t) in d.tiers.into_iter().enumerate() {
        if t.offset <= 0. {
            return Err(
                "PSDD requires positive plane distances. Save this off-center cut as .ogs or .gcs."
                    .into(),
            );
        }
        let angle = if t.side == "Pavilion" {
            -t.angle
        } else {
            t.angle
        };
        let mut tier = TierTable::new(
            t.label,
            NativeMeetConstraint::ScaleReference { mast: t.offset },
            vec![],
        )
        .with_tier_id(Some(k as u64))
        .with_angle_deg(Some(angle))
        .with_indices(Some(t.indices.clone()));
        if t.frosted.len() == t.indices.len() {
            tier.frosted = true
        } else {
            tier.frosted_facets = t.frosted
        }
        if !t.note.is_empty() {
            tier.note = Some(t.note.clone());
            tier.original_notes = Some(t.note)
        }
        tiers.push(tier)
    }
    let [x, y, z] = d.rough;
    let model = GemMaterial::built_in()
        .iter()
        .find(|m| m.name == d.material);
    let effects = model
        .filter(|_| d.spectral)
        .map(|m| file_axes(m, d.orientation))
        .unwrap_or_default();
    let material = model.map(|m| m.name.to_string());
    let file = DesignFile::new(
        PreformTable::new(NativePreformShape::Block, 0.5 * y, x / y, z),
        MaterialTable::new(material, Some(d.sg), Some(d.ri)),
        ScheduleTable {
            gemcad_version: "GemCad 5.0".into(),
            gear_teeth: d.gear,
            gear_reference_angle: 0.,
            symmetry_order: d.symmetry,
            mirror: d.mirror,
            refractive_index: d.ri,
            headers: d.headers,
            footnotes: d.footnotes,
            unknown: Default::default(),
        },
        Some(d.diameter),
        tiers,
    )
    .with_render_effects(effects)
    .with_meta(DesignMetadata {
        title: d.title,
        designer: d.author,
        shape: d.shape,
        designer_info: d.credits.designer_info,
        source_citation: d.credits.source_citation,
        source_url: d.credits.source_url,
        copyright: d.credits.copyright,
        license: d.credits.license,
        ..Default::default()
    });
    design::to_string(&file).map_err(|e| e.to_string())
}
