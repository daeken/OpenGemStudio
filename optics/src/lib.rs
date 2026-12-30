//! Two browser modules. The native design solver is loaded only for PSDD files.
#[cfg(all(not(feature = "psdd"), feature = "xml"))]
mod exchange;
mod orientation;
#[cfg(feature = "psdd")]
mod psdd;
#[cfg(not(feature = "psdd"))]
mod tracer;
