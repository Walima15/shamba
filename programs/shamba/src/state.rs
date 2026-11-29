use anchor_lang::prelude::*;

/// What the sensor kit measures. The MVP kits report all three.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum SensorType {
    Combo,
    Rainfall,
    SoilMoisture,
    Temperature,
}

/// One sample inside a signed batch. The batch itself is not stored on chain.
///
/// Units are scaled integers so the program never uses floats:
/// rainfall_mm_x10 12.3 mm is 123, soil_moisture_x10 40.0% is 400,
/// temperature_c_x10 25.5 C is 255.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct ReadingSample {
    pub timestamp: i64,
    pub rainfall_mm_x10: u16,
    pub soil_moisture_x10: u16,
    pub temperature_c_x10: i16,
}

/// Global counters and the thresholds a flag must beat.
#[account]
#[derive(InitSpace)]
pub struct Network {
    pub authority: Pubkey,
    pub device_count: u32,
    pub reading_count: u64,
    pub rainfall_threshold_x10: u16,
    pub moisture_threshold_x10: u16,
    pub temperature_threshold_x10: u16,
    pub nearby_meters: u64,
    pub bump: u8,
}

/// A registered sensor. Points live here so a leaderboard is one account read.
#[account]
#[derive(InitSpace)]
pub struct Device {
    pub device_key: Pubkey,
    pub owner: Pubkey,
    /// Degrees times 10_000, truncated to 0.001 degree (about 111 m).
    pub lat_e4: i32,
    pub lon_e4: i32,
    pub sensor_type: SensorType,
    pub registered_at: i64,
    pub last_reading_at: i64,
    pub readings_submitted: u64,
    pub readings_flagged: u64,
    pub uptime_points: u64,
    pub accuracy_points: u64,
    pub bump: u8,
}

/// One slot in the per-device ring. The full samples stay off chain.
/// Anyone with those samples can hash them and compare `payload_hash`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, Default)]
pub struct ReadingSlot {
    pub seq: u64,
    pub first_ts: i64,
    pub last_ts: i64,
    pub sample_count: u16,
    pub payload_hash: [u8; 32],
    pub rainfall_sum_x10: u32,
    pub moisture_sum_x10: u32,
    pub temp_sum_x10: i32,
    /// 0 = good so far, 1 = a nearby device flagged it.
    pub flagged: u8,
}

/// Fixed-size log. Registration pays the rent deposit once.
/// Submitting a reading only pays the transaction fee.
#[account]
#[derive(InitSpace)]
pub struct ReadingLog {
    pub device: Pubkey,
    pub slots: [ReadingSlot; 16],
    pub bump: u8,
}

/// Logged so an indexer can keep history after the ring overwrites a slot.
#[event]
pub struct ReadingSubmitted {
    pub device: Pubkey,
    pub seq: u64,
    pub first_ts: i64,
    pub last_ts: i64,
    pub sample_count: u16,
    pub payload_hash: [u8; 32],
    pub rainfall_avg_x10: u32,
    pub moisture_avg_x10: u32,
    pub temp_avg_x10: i32,
    pub lat_e4: i32,
    pub lon_e4: i32,
}

#[event]
pub struct ReadingFlagged {
    pub suspect: Pubkey,
    pub flagger: Pubkey,
    pub seq: u64,
    pub rainfall_diff_x10: u32,
    pub moisture_diff_x10: u32,
    pub temperature_diff_x10: u32,
}
