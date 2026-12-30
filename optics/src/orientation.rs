//! The spectral view measures azimuth from the zero tooth (+Z) toward +X.
//! Its roll is right-handed about gamma, from the increasing-azimuth tangent.
//! Store both principal lines so switching conventions preserves the full frame.
use glam::DVec3;
use pleochroma::optics::{
    GemMaterial, birefringence::alpha_axis_from_turn, materials::OpticalCharacter,
};

pub fn biaxial(m: &GemMaterial) -> bool {
    matches!(
        m.optical_character,
        OpticalCharacter::BiaxialPositive | OpticalCharacter::BiaxialNegative
    )
}

pub fn axes([tilt, az, roll]: [f64; 3]) -> (DVec3, DVec3) {
    let (st, ct) = tilt.to_radians().sin_cos();
    let (sa, ca) = az.to_radians().sin_cos();
    let gamma = DVec3::new(st * sa, ct, st * ca);
    let tangent = DVec3::new(ca, 0., -sa);
    let (sr, cr) = roll.to_radians().sin_cos();
    let alpha = tangent * cr + gamma.cross(tangent) * sr;
    (gamma, alpha)
}

pub fn defaults(m: &GemMaterial) -> (DVec3, Option<DVec3>) {
    let gamma = m.c_axis;
    let alpha = biaxial(m).then(|| {
        m.alpha_axis
            .unwrap_or_else(|| alpha_axis_from_turn(gamma, 0.))
            .as_dvec3()
    });
    (gamma.as_dvec3(), alpha)
}

// Alpha and -alpha specify the same line. Use a half-turn interval here.
pub fn turn(gamma: DVec3, zero: DVec3, alpha: DVec3) -> f64 {
    let t = gamma
        .dot(zero.cross(alpha))
        .atan2(zero.dot(alpha))
        .to_degrees()
        .rem_euclid(180.);
    if t > 180. - 1e-8 { 0. } else { t }
}

pub fn coordinates(gamma: DVec3, alpha: Option<DVec3>) -> [f64; 3] {
    let norm = gamma.try_normalize().unwrap_or(DVec3::Y);
    let tilt = norm.y.clamp(-1., 1.).acos().to_degrees();
    let az = if norm.x.hypot(norm.z) < 1e-10 {
        0.
    } else {
        norm.x.atan2(norm.z)
    };
    let (sa, ca) = az.sin_cos();
    let roll = alpha.map_or(0., |v| turn(norm, DVec3::new(ca, 0., -sa), v));
    [tilt, az.to_degrees().rem_euclid(360.), roll]
}
