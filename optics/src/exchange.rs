//! Decode with Pleochroma's open format library. Keep flags, metadata and the
//! side of a zero-degree facet explicit across JSON (JSON loses negative zero).
use pleochroma_formats::{
    asc::{AscSchedule, AscTier, decode_asc_bytes, parse_asc},
    gcs::{GcsDesign, parse_gcs},
    gem::{GemDesign, gem_to_asc_schedule, parse_gem},
};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

fn schedule(d: AscSchedule) -> Value {
    let tiers: Vec<_> = d
        .tiers
        .iter()
        .map(|t| {
            json!({
                "pavilion":t.angle_deg.is_sign_negative(),"angle":t.angle_deg.abs(),
                "offset":t.mast,"label":t.name,"note":t.notes,"indices":t.indices,
                "names":t.index_names
            })
        })
        .collect();
    json!({"gear":d.gear_teeth,"reference":d.gear_reference_angle,"symmetry":d.symmetry_order,
        "mirror":d.mirror,"ri":d.refractive_index,"headers":d.headers,"footnotes":d.footnotes,
        "tiers":tiers,"warnings":d.warnings})
}

fn gcs(mut d: GcsDesign, text: &str) -> Value {
    // Track presence independently of the open reader's numeric defaults.
    // The desktop app also uses header1 when saving an imported GemCad file.
    // That line may contain anything, including a credit distinct from author.
    use quick_xml::{Reader, XmlVersion, events::Event};
    let mut xml = Reader::from_str(text);
    let (mut clarity, mut density, mut color) = (false, false, false);
    let mut header1 = None;
    loop {
        let element = match xml.read_event() {
            Ok(Event::Start(t) | Event::Empty(t)) => t,
            Ok(Event::Eof) | Err(_) => break,
            _ => continue,
        };
        match element.name().as_ref() {
            "render" => {
                (clarity, density, color) = (false, false, false);
                for a in element.attributes().flatten() {
                    match a.key.as_ref() {
                        "clarity" => clarity = true,
                        "density" => density = true,
                        _ => {}
                    }
                }
            }
            "color" => color = true,
            "info" => {
                if let Some(attr) = element
                    .attributes()
                    .flatten()
                    .find(|a| a.key.as_ref() == "header1")
                {
                    header1 = attr
                        .normalized_value(XmlVersion::Implicit1_0)
                        .ok()
                        .map(|s| s.into_owned());
                }
            }
            _ => {}
        }
    }
    if header1.is_some() {
        d.warnings
            .retain(|s| !s.contains("unknown attribute `header1` on <info> ignored"));
    }
    if let Some(r) = &mut d.render {
        if !clarity {
            r.clarity = 100.;
        }
        if !density {
            r.density = 1.;
        }
        if !color {
            (r.color.r, r.color.g, r.color.b) = (1., 1., 1.);
        }
    }
    let mut mismatch = false;
    let mut disagreements = 0;
    let gear = d.index.gear;
    let mut tiers = Vec::new();
    for t in &d.tiers {
        // Store the actual horizontal normal in the studio's common frame.
        // GCS index_angle winds in opposite directions above and below the girdle.
        let mut indices = Vec::new();
        let mut frosted = Vec::new();
        for f in &t.facets {
            let [x, y, z] = f.normal;
            if f.vertices.iter().any(|p| {
                (x * p.x + y * p.y + z * p.z - t.depth).abs() > 1e-4 * (1. + t.depth.abs())
            }) {
                mismatch = true;
            }
            let index = if x.hypot(y) < 1e-10 {
                0.
            } else {
                x.atan2(-y).to_degrees().rem_euclid(360.) * f64::from(gear) / 360.
            };
            if x.hypot(y) > 1e-8 {
                let winding = if t.angle_deg >= 90. { -1. } else { 1. };
                let predicted = winding * index * 360. / f64::from(gear);
                if ((predicted - f.index_angle_deg + 180.).rem_euclid(360.) - 180.).abs() > 1e-5 {
                    disagreements += 1;
                }
            }
            indices.push(index);
            if f.frosting.map_or(t.is_frosted(), |v| v > 0.) {
                frosted.push(index);
            }
        }
        let a = t.to_signed_asc_angle();
        tiers.push(
            json!({"pavilion":a.is_sign_negative(),"angle":a.abs(),"offset":t.depth,
            "indices":indices,"frosted":frosted,"label":t.name,"note":t.instructions,
            "hidden":!t.visible,"preform":t.guide}),
        );
    }
    if disagreements > 0 {
        d.warnings.push(format!("{disagreements} facet index angles disagree with their normals. The horizontal normals set the index positions. Check winding before cutting."));
    }
    if mismatch {
        d.warnings.push(
            "Facet vertices and tier depths disagree. This design uses the tier depths.".into(),
        );
    }
    let i = d.info.unwrap_or_default();
    let r = d.render;
    json!({"gear":gear,"gcsIndex":[d.index.base,f64::from(d.index.symmetry),f64::from(d.index.mirror)],"ri":r.as_ref().map(|v|v.refractive_index),"tiers":tiers,
           "warnings":d.warnings,"headers":[i.title,i.author,i.header2,i.header3],
           "footnotes":[i.footer1,i.footer2,i.footer3,i.footer4],
           "info":{"header1":header1,"date":i.date,"shape":i.shape,"ri_min":i.ri_min,"ri_max":i.ri_max,
                   "size_min":i.size_min,"size_max":i.size_max},
           "render":r.map(|m|json!({"name":m.material,"dispersion":m.dispersion,"clarity":m.clarity,
                 "density":m.density,"lighting":m.lighting_model,"color":[m.color.r,m.color.g,m.color.b]}))})
}

// GemCad's plane stores the full azimuth. The normal .gem -> .asc convenience
// conversion snaps cheater teeth to hundredths. That is visible on stretched
// cuts, so recover the tooth from each original plane before serializing.
fn gem(raw: &GemDesign) -> Result<Value, String> {
    if raw.facets.len() > 1536 {
        return Err("This GemCad design exceeds the facet limit.".into());
    }
    let mut s = gem_to_asc_schedule(raw);
    let mut groups: Vec<(i32, AscTier)> = Vec::new();
    for f in &raw.facets {
        let a = f.angle_deg();
        let d = f.distance();
        let group = groups.iter().position(|(num, t)| {
            *num == f.tier
                && t.angle_deg.is_sign_negative() == a.is_sign_negative()
                && (a - t.angle_deg).abs() < 1e-9
                && (d - t.mast).abs() < 1e-10
        });
        let pos = group.unwrap_or_else(|| {
            groups.push((
                f.tier,
                AscTier {
                    angle_deg: a,
                    mast: d,
                    ..Default::default()
                },
            ));
            groups.len() - 1
        });
        let t = &mut groups[pos].1;
        if let Some(n) = &f.name
            && !n.is_empty()
        {
            if !t.name.split('/').any(|part| part == n) {
                if !t.name.is_empty() {
                    t.name.push('/');
                }
                t.name.push_str(n);
            }
            t.index_names.push((t.indices.len(), n.clone()));
        }
        if !f.instructions.is_empty() && !t.notes.lines().any(|line| line == f.instructions) {
            if !t.notes.is_empty() {
                t.notes.push('\n');
            }
            t.notes.push_str(&f.instructions);
        }
        t.indices.push(raw.tooth_of(f));
    }
    s.tiers = groups.into_iter().map(|(_, t)| t).collect();
    Ok(schedule(s))
}
// Some archived schedules have a line break immediately after an empty
// G (instruction) marker. Ask the open reader about the original first.
// Only rejoin lines it explicitly classified as ignored free text. Keep
// the original geometry and accept only an exact assignment of the text
// to previously empty note fields. All ambiguous cases retain the warning.
fn wrapped_notes(text: &str, d: &mut AscSchedule) {
    let warnings: std::collections::BTreeMap<usize, usize> = d
        .warnings
        .iter()
        .enumerate()
        .filter_map(|(index, w)| {
            let (n, _) = w
                .strip_prefix("line ")?
                .split_once(": ignored free text inside or after an 'a' record:")?;
            Some((n.parse().ok()?, index))
        })
        .collect();
    if warnings.is_empty() {
        return;
    }
    let mut trial = String::with_capacity(text.len());
    let mut pending = Vec::new();
    let mut marker = false;
    for (i, line) in text.lines().enumerate() {
        let n = i + 1;
        if marker && let Some(&index) = warnings.get(&n) {
            let note = line.split_whitespace().collect::<Vec<_>>().join(" ");
            pending.push((index, n, note));
            trial.push(' ');
        } else if i != 0 {
            trial.push('\n');
        }
        trial.push_str(line);
        marker = line.split_whitespace().next_back() == Some("G");
    }
    if pending.is_empty() {
        return;
    }
    let Ok(candidate) = parse_asc(&trial) else {
        return;
    };
    if candidate.tiers.len() != d.tiers.len() {
        return;
    }
    let changes: Vec<_> = d
        .tiers
        .iter()
        .zip(&candidate.tiers)
        .enumerate()
        .filter(|(_, (before, after))| before.notes.is_empty() && !after.notes.is_empty())
        .map(|(tier, (_, after))| (tier, &after.notes))
        .collect();
    if changes.len() != pending.len()
        || changes
            .iter()
            .zip(&pending)
            .any(|((_, note), (_, _, expect))| *note != expect)
    {
        return;
    }
    for ((tier, _), (index, line, note)) in changes.into_iter().zip(pending) {
        d.tiers[tier].notes = note;
        d.warnings[index] = format!(
            "Line {line}: recovered a wrapped tier note after an empty G marker. Check the instruction."
        );
    }
}

fn decode(kind: &str, bytes: &[u8]) -> Result<Value, String> {
    if bytes.len() > 8_000_000 {
        return Err("This design exceeds the 8 MB file limit.".into());
    }
    match kind {
        "asc" => {
            let raw = decode_asc_bytes(bytes);
            let unpadded = raw.trim_end_matches('\0');
            let padding = raw.len() - unpadded.len();
            let mut text = unpadded.replace('−', "-");
            // Files exported by a few older programs omit the literal g on the gear line.
            if let Some((title, rest)) = text.split_once('\n')
                && title.trim().to_ascii_lowercase().starts_with("gemcad")
            {
                let fields: Vec<_> = rest
                    .lines()
                    .next()
                    .unwrap_or("")
                    .split_whitespace()
                    .collect();
                if (1..=2).contains(&fields.len()) && fields[0].parse::<i32>().is_ok() {
                    text.insert_str(title.len() + 1, "g ");
                }
            }
            // Eleven schedules in the DataVue study specify "I 1.00".
            // It cannot predict refraction in air. Import their geometry only
            // and let the studio label its own working RI explicitly.
            let air_line = |s: &str| {
                let mut words = s.split_whitespace();
                words.next() == Some("I")
                    && words.next().and_then(|n| n.parse::<f64>().ok()) == Some(1.)
                    && words.next().is_none()
            };
            let unspecified = text.lines().any(air_line);
            if unspecified {
                text = text
                    .lines()
                    .map(|s| if air_line(s) { "I 1.54" } else { s })
                    .collect::<Vec<_>>()
                    .join("\n");
            }
            let mut d = parse_asc(&text).map_err(|e| e.to_string())?;
            wrapped_notes(&text, &mut d);
            if padding > 0 {
                d.warnings.push(format!(
                    "Skipped {padding} bytes of trailing NUL padding in the ASC file."
                ));
            }
            let mut doc = schedule(d);
            if unspecified {
                doc["ri"] = json!(1);
            }
            Ok(doc)
        }
        "gcs" => {
            let text = decode_asc_bytes(bytes);
            let doc = parse_gcs(&text).map_err(|e| e.to_string())?;
            if doc.tiers.len() > 512
                || doc.tiers.iter().map(|t| t.facets.len()).sum::<usize>() > 1536
            {
                return Err("The file exceeds the studio tier or facet limit.".into());
            }
            Ok(gcs(doc, &text))
        }
        "gem" => {
            let raw = parse_gem(bytes).map_err(|e| e.to_string())?;
            if raw.gear == 0 || raw.gear.unsigned_abs() > 512 {
                return Err("Unsupported GemCad index gear.".into());
            }
            let mut doc = gem(&raw)?;
            // Keep empty headings in place so that H3 cannot become the author.
            doc["headers"] = json!(raw.headings);
            doc["footnotes"] = json!(raw.footnotes);
            doc["vertexScale"] = json!(raw.vertex_scale);
            if let Some(preform) = raw.preform {
                let mut p = gem(&preform)?;
                p["headers"] = json!(preform.headings);
                p["footnotes"] = json!(preform.footnotes);
                doc["preform"] = p;
                if let Some(w) = doc["warnings"].as_array_mut() {
                    w.retain(|v| !v.as_str().is_some_and(|s| s.contains("embeds a preform")));
                }
            }
            Ok(doc)
        }
        _ => Err("Unsupported exchange format.".into()),
    }
}

#[wasm_bindgen]
pub fn decode_file(kind: &str, bytes: &[u8]) -> Result<String, String> {
    decode(kind, bytes).map(|v| v.to_string())
}
