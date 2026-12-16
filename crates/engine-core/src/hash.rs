//! State hashing shared by all modules (no other dependencies, so it
//! cannot create module cycles).

/// FNV-1a, 64 bit. Tiny, dependency-free and stable across platforms.
#[derive(Debug)]
pub(crate) struct Fnv1a(u64);

impl Fnv1a {
    pub(crate) fn new() -> Self {
        Self(0xCBF2_9CE4_8422_2325)
    }

    pub(crate) fn write_u64(&mut self, value: u64) {
        for byte in value.to_le_bytes() {
            self.0 ^= u64::from(byte);
            self.0 = self.0.wrapping_mul(0x0000_0100_0000_01B3);
        }
    }

    pub(crate) fn write_f32s(&mut self, values: &[f32]) {
        for v in values {
            self.write_u64(u64::from(v.to_bits()));
        }
    }

    pub(crate) fn finish(&self) -> u64 {
        self.0
    }
}
