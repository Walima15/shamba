use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ShambaError;
use crate::hash::hash_samples;
use crate::state::*;

/// The sensor signs this transaction. A separate payer may pay the fee,
/// which is how a gateway can submit for a device that holds no SOL.
///
/// The samples are checked, summarized, and hashed. Only the hash and the
/// sums are written into the device's ring. The raw batch is not stored.
#[derive(Accounts)]
pub struct SubmitReading<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub device_key: Signer<'info>,
    #[account(
        mut,
        seeds = [DEVICE_SEED, device_key.key().as_ref()],
        bump = device.bump
    )]
    pub device: Account<'info, Device>,
    #[account(
        mut,
        seeds = [LOG_SEED, device_key.key().as_ref()],
        bump = reading_log.bump
    )]
    pub reading_log: Account<'info, ReadingLog>,
    #[account(
        mut,
        seeds = [NETWORK_SEED],
        bump = network.bump
    )]
    pub network: Account<'info, Network>,
}

pub fn handle_submit_reading(
    ctx: Context<SubmitReading>,
    seq: u64,
    samples: Vec<ReadingSample>,
) -> Result<()> {
    require!(!samples.is_empty(), ShambaError::BatchEmpty);
    require!(
        samples.len() <= MAX_BATCH as usize,
        ShambaError::BatchTooLarge
    );
    require!(
        seq == ctx.accounts.device.readings_submitted,
        ShambaError::UnexpectedSeq
    );

    let mut previous = samples[0].timestamp;
    for sample in samples.iter().skip(1) {
        require!(
            sample.timestamp > previous,
            ShambaError::TimestampsNotOrdered
        );
        previous = sample.timestamp;
    }

    let first_ts = samples[0].timestamp;
    let last_ts = samples[samples.len() - 1].timestamp;
    require!(
        last_ts - first_ts <= MAX_BATCH_SPAN_SECONDS,
        ShambaError::BatchTooLong
    );

    let now = Clock::get()?.unix_timestamp;
    require!(
        last_ts <= now + MAX_FUTURE_DRIFT_SECONDS,
        ShambaError::TimestampInFuture
    );
    require!(
        first_ts >= now - MAX_AGE_SECONDS,
        ShambaError::TimestampTooOld
    );
    if ctx.accounts.device.last_reading_at != 0 {
        require!(
            first_ts > ctx.accounts.device.last_reading_at,
            ShambaError::StaleReading
        );
    }

    let mut rainfall_sum: u32 = 0;
    let mut moisture_sum: u32 = 0;
    let mut temp_sum: i32 = 0;
    for sample in &samples {
        require!(
            sample.rainfall_mm_x10 <= MAX_RAINFALL_X10
                && sample.soil_moisture_x10 <= MAX_MOISTURE_X10
                && sample.temperature_c_x10 >= MIN_TEMPERATURE_X10
                && sample.temperature_c_x10 <= MAX_TEMPERATURE_X10,
            ShambaError::ReadingOutOfRange
        );
        rainfall_sum = rainfall_sum
            .checked_add(sample.rainfall_mm_x10 as u32)
            .expect("rainfall sum fits");
        moisture_sum = moisture_sum
            .checked_add(sample.soil_moisture_x10 as u32)
            .expect("moisture sum fits");
        temp_sum = temp_sum
            .checked_add(sample.temperature_c_x10 as i32)
            .expect("temperature sum fits");
    }

    let count = samples.len() as u16;
    let payload_hash = hash_samples(&samples);
    let index = (seq % LOG_CAPACITY as u64) as usize;
    let device_key = ctx.accounts.device.device_key;
    let lat_e4 = ctx.accounts.device.lat_e4;
    let lon_e4 = ctx.accounts.device.lon_e4;

    ctx.accounts.reading_log.slots[index] = ReadingSlot {
        seq,
        first_ts,
        last_ts,
        sample_count: count,
        payload_hash,
        rainfall_sum_x10: rainfall_sum,
        moisture_sum_x10: moisture_sum,
        temp_sum_x10: temp_sum,
        flagged: 0,
    };

    let points = count as u64 * POINTS_PER_SAMPLE;
    {
        let device = &mut ctx.accounts.device;
        device.readings_submitted = device
            .readings_submitted
            .checked_add(1)
            .expect("reading count fits");
        device.last_reading_at = last_ts;
        device.uptime_points = device
            .uptime_points
            .checked_add(points)
            .expect("uptime points fit");
        device.accuracy_points = device
            .accuracy_points
            .checked_add(points)
            .expect("accuracy points fit");
    }

    {
        let network = &mut ctx.accounts.network;
        network.reading_count = network
            .reading_count
            .checked_add(1)
            .expect("network reading count fits");
    }

    emit!(ReadingSubmitted {
        device: device_key,
        seq,
        first_ts,
        last_ts,
        sample_count: count,
        payload_hash,
        rainfall_avg_x10: rainfall_sum / count as u32,
        moisture_avg_x10: moisture_sum / count as u32,
        temp_avg_x10: temp_sum / count as i32,
        lat_e4,
        lon_e4,
    });

    msg!("Reading stored");
    Ok(())
}
