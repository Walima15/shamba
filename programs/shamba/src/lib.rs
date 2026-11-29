//! Shamba keeps three kinds of account:
//!
//! - `Network` — one per deployment. Thresholds and counters.
//! - `Device` — one per sensor. Owner, rounded GPS, and reward points.
//! - `ReadingLog` — one per sensor, fixed size. The last 16 batch summaries.
//!
//! A batch of samples is signed by the sensor (it signs the transaction),
//! checked, then reduced to a hash plus sums. The raw samples are not stored.
//! Registration pays the rent deposit. Later submissions pay only the fee.

pub mod constants;
pub mod error;
pub mod geo;
pub mod hash;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use error::*;
pub use geo::{meters_between, round_lat, round_lon};
pub use hash::hash_samples;
pub use instructions::*;
pub use state::*;

declare_id!("4wqcqpkmNrj8RSNB8HdvNGx1uC8LbAMozigurQWnsVrj");

// The log array length in `state.rs` is 16. Keep the two numbers the same.
const _: () = assert!(LOG_CAPACITY == 16);

#[program]
pub mod shamba {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        crate::instructions::initialize::handle_initialize(ctx)
    }

    pub fn register_device(
        ctx: Context<RegisterDevice>,
        device_key: Pubkey,
        lat_e4: i32,
        lon_e4: i32,
        sensor_type: SensorType,
    ) -> Result<()> {
        crate::instructions::register_device::handle_register_device(
            ctx,
            device_key,
            lat_e4,
            lon_e4,
            sensor_type,
        )
    }

    pub fn submit_reading(
        ctx: Context<SubmitReading>,
        seq: u64,
        samples: Vec<ReadingSample>,
    ) -> Result<()> {
        crate::instructions::submit_reading::handle_submit_reading(ctx, seq, samples)
    }

    pub fn flag_reading(
        ctx: Context<FlagReading>,
        suspect_seq: u64,
        witness_seq: u64,
    ) -> Result<()> {
        crate::instructions::flag_reading::handle_flag_reading(ctx, suspect_seq, witness_seq)
    }
}
