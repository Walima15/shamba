use solana_sha256_hasher::hash;

use crate::constants::MAX_BATCH;
use crate::state::ReadingSample;

const SAMPLE_BYTES: usize = 14;

/// SHA-256 of the batch in a fixed byte layout.
///
/// The device signs the transaction that contains these samples, so Solana
/// already checks that signature before this program runs. The hash is what
/// we keep: a researcher with the same samples can recompute it and prove
/// the on-chain summary came from that batch.
pub fn hash_samples(samples: &[ReadingSample]) -> [u8; 32] {
    let mut buf = [0u8; MAX_BATCH as usize * SAMPLE_BYTES];
    let mut offset = 0;
    for sample in samples {
        buf[offset..offset + 8].copy_from_slice(&sample.timestamp.to_le_bytes());
        offset += 8;
        buf[offset..offset + 2].copy_from_slice(&sample.rainfall_mm_x10.to_le_bytes());
        offset += 2;
        buf[offset..offset + 2].copy_from_slice(&sample.soil_moisture_x10.to_le_bytes());
        offset += 2;
        buf[offset..offset + 2].copy_from_slice(&sample.temperature_c_x10.to_le_bytes());
        offset += 2;
    }
    let digest = hash(&buf[..offset]);
    let bytes = digest.as_ref();
    let mut out = [0u8; 32];
    out.copy_from_slice(bytes);
    out
}
