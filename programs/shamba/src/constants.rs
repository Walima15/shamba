use anchor_lang::prelude::*;

/// One network account for the whole devnet deployment.
#[constant]
pub const NETWORK_SEED: &[u8] = b"network";

/// One device account per sensor public key.
#[constant]
pub const DEVICE_SEED: &[u8] = b"device";

/// One fixed-size reading log per sensor. Rent is paid once, at registration.
#[constant]
pub const LOG_SEED: &[u8] = b"log";

/// How many recent batches a device keeps on chain.
/// Older batches are overwritten. At one batch every 5 minutes this is 80 minutes.
pub const LOG_CAPACITY: usize = 16;

/// Samples in one `submit_reading`. A batch is one transaction, one log slot.
#[constant]
pub const MAX_BATCH: u16 = 12;

/// A batch may cover at most one hour.
#[constant]
pub const MAX_BATCH_SPAN_SECONDS: i64 = 60 * 60;

/// Reject a timestamp more than two minutes ahead of the cluster clock.
#[constant]
pub const MAX_FUTURE_DRIFT_SECONDS: i64 = 120;

/// Reject a batch whose first sample is older than two hours.
#[constant]
pub const MAX_AGE_SECONDS: i64 = 2 * 60 * 60;

/// A witness reading must describe roughly the same time.
#[constant]
pub const MAX_WITNESS_LAG_SECONDS: u64 = 15 * 60;

/// Devices farther apart than this cannot flag each other.
#[constant]
pub const NEARBY_METERS: u64 = 10_000;

/// Rainfall disagreement that counts as a bad reading, in tenths of a millimetre.
/// 50 = 5.0 mm.
#[constant]
pub const RAINFALL_THRESHOLD_X10: u16 = 50;

/// Soil-moisture disagreement, in tenths of a percent. 150 = 15.0%.
#[constant]
pub const MOISTURE_THRESHOLD_X10: u16 = 150;

/// Temperature disagreement, in tenths of a degree. 30 = 3.0 C.
#[constant]
pub const TEMPERATURE_THRESHOLD_X10: u16 = 30;

/// One point per sample stored. Flagging removes that batch's accuracy points.
#[constant]
pub const POINTS_PER_SAMPLE: u64 = 1;

/// 500.0 mm in one sample. Above this the sensor reading is nonsense, not weather.
#[constant]
pub const MAX_RAINFALL_X10: u16 = 5_000;

/// 100.0% soil moisture.
#[constant]
pub const MAX_MOISTURE_X10: u16 = 1_000;

#[constant]
pub const MIN_TEMPERATURE_X10: i16 = -400;

#[constant]
pub const MAX_TEMPERATURE_X10: i16 = 700;
