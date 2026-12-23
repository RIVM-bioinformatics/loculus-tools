//! Unit tests for the sequence alphabets module (`crate::alphabets`).
//!
//! Declared via `mod alphabets;` inside `src/tests/mod.rs` (compiled only under
//! `#[cfg(test)]`) so `alphabets.rs` stays focused on implementation code.

use crate::alphabets::*;

#[test]
fn iupac_contains_upper_and_lower() {
    assert!(IUPAC.contains(b'A'));
    assert!(IUPAC.contains(b'a'));
    assert!(IUPAC.contains(b'G'));
    assert!(IUPAC.contains(b'g'));
    assert!(IUPAC.contains(b'N'));
    assert!(IUPAC.contains(b'n'));
    assert!(!IUPAC.contains(b'-')); // gap is not IUPAC
    assert!(!IUPAC.contains(b' '));
    assert!(!IUPAC.contains(b'1'));
}

#[test]
fn gap_contains_only_dash() {
    assert!(GAP.contains(b'-'));
    assert!(!GAP.contains(b'A'));
    assert!(!GAP.contains(b' '));
}

#[test]
fn is_iupac_and_is_gap_helpers() {
    assert!(is_iupac(b'A'));
    assert!(is_iupac(b'n'));
    assert!(!is_iupac(b'-'));
    assert!(!is_iupac(b' '));
    assert!(is_gap(b'-'));
    assert!(!is_gap(b'A'));
}
