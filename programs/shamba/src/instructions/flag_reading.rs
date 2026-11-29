use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ShambaError;
use crate::geo::meters_between;
use crate::state::*;

const LOG_DEVICE_END: usize = 8 + 32;
const SLOT_LEN: usize = 71;
const SLOT_FLAGGED_OFFSET: usize = 70;

/// A nearby device flags a stored batch that disagrees with its own batch.
///
/// The program checks distance, time, and the threshold. It does not decide
/// which of the two devices is the outlier. The cross-check service must
/// compare each device with the nearby median and only flag the outlier.
///
/// The two log accounts use `AccountInfo` on purpose. Deserializing two full
/// `ReadingLog` values in one instruction would overflow the BPF stack.
#[derive(Accounts)]
pub struct FlagReading<'info> {
    pub flagger_key: Signer<'info>,
    #[account(
        seeds = [DEVICE_SEED, flagger_key.key().as_ref()],
        bump = flagger.bump
    )]
    pub flagger: Account<'info, Device>,
    /// CHECK: PDA seeds checked; slot data is read without loading the full log.
    #[account(
        seeds = [LOG_SEED, flagger_key.key().as_ref()],
        bump,
    )]
    pub flagger_log: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [DEVICE_SEED, suspect.device_key.as_ref()],
        bump = suspect.bump
    )]
    pub suspect: Account<'info, Device>,
    /// CHECK: PDA seeds checked; only one slot byte is written here.
    #[account(
        mut,
        seeds = [LOG_SEED, suspect.device_key.as_ref()],
        bump,
    )]
    pub suspect_log: UncheckedAccount<'info>,
    #[account(
        seeds = [NETWORK_SEED],
        bump = network.bump
    )]
    pub network: Account<'info, Network>,
}

pub fn handle_flag_reading(
    ctx: Context<FlagReading>,
    suspect_seq: u64,
    witness_seq: u64,
) -> Result<()> {
    require!(
        ctx.accounts.flagger.device_key != ctx.accounts.suspect.device_key,
        ShambaError::SameDevice
    );

    let suspect_slot = slot_at(&ctx.accounts.suspect_log, suspect_seq)?;
    require!(suspect_slot.flagged == 0, ShambaError::AlreadyFlagged);

    let witness_slot = slot_at(&ctx.accounts.flagger_log, witness_seq)?;
    require!(witness_slot.flagged == 0, ShambaError::WitnessFlagged);

    let gap = (suspect_slot.last_ts - witness_slot.last_ts).unsigned_abs();
    require!(gap <= MAX_WITNESS_LAG_SECONDS, ShambaError::TimeTooFarApart);

    let meters = meters_between(
        ctx.accounts.flagger.lat_e4,
        ctx.accounts.flagger.lon_e4,
        ctx.accounts.suspect.lat_e4,
        ctx.accounts.suspect.lon_e4,
    );
    require!(
        meters <= ctx.accounts.network.nearby_meters,
        ShambaError::NotNearby
    );

    let rain_diff = avg_u(suspect_slot.rainfall_sum_x10, suspect_slot.sample_count)
        .abs_diff(avg_u(witness_slot.rainfall_sum_x10, witness_slot.sample_count));
    let moisture_diff = avg_u(suspect_slot.moisture_sum_x10, suspect_slot.sample_count)
        .abs_diff(avg_u(
            witness_slot.moisture_sum_x10,
            witness_slot.sample_count,
        ));
    let temp_diff = avg_i(suspect_slot.temp_sum_x10, suspect_slot.sample_count).abs_diff(avg_i(
        witness_slot.temp_sum_x10,
        witness_slot.sample_count,
    ));

    let disagrees = rain_diff > ctx.accounts.network.rainfall_threshold_x10 as u32
        || moisture_diff > ctx.accounts.network.moisture_threshold_x10 as u32
        || temp_diff > ctx.accounts.network.temperature_threshold_x10 as u32;
    require!(disagrees, ShambaError::ReadingAgrees);

    set_slot_flagged(&ctx.accounts.suspect_log, suspect_seq)?;

    let slash = suspect_slot.sample_count as u64 * POINTS_PER_SAMPLE;
    let suspect_key = ctx.accounts.suspect.device_key;
    let flagger_key = ctx.accounts.flagger.device_key;
    {
        let suspect = &mut ctx.accounts.suspect;
        suspect.accuracy_points = suspect.accuracy_points.saturating_sub(slash);
        suspect.readings_flagged = suspect
            .readings_flagged
            .checked_add(1)
            .expect("flag count fits");
    }

    emit!(ReadingFlagged {
        suspect: suspect_key,
        flagger: flagger_key,
        seq: suspect_seq,
        rainfall_diff_x10: rain_diff,
        moisture_diff_x10: moisture_diff,
        temperature_diff_x10: temp_diff,
    });

    msg!("Reading flagged");
    Ok(())
}

fn slot_at(log: &UncheckedAccount<'_>, seq: u64) -> Result<ReadingSlot> {
    let data = log.try_borrow_data()?;
    let index = (seq % LOG_CAPACITY as u64) as usize;
    let start = LOG_DEVICE_END + index * SLOT_LEN;
    let end = start + SLOT_LEN;
    let slice = data
        .get(start..end)
        .ok_or(error!(ShambaError::ReadingNotInWindow))?;
    let mut cursor: &[u8] = slice;
    let stored = ReadingSlot::deserialize(&mut cursor)?;
    require!(
        stored.sample_count > 0 && stored.seq == seq,
        ShambaError::ReadingNotInWindow
    );
    Ok(stored)
}

fn set_slot_flagged(log: &UncheckedAccount<'_>, seq: u64) -> Result<()> {
    let mut data = log.try_borrow_mut_data()?;
    let index = (seq % LOG_CAPACITY as u64) as usize;
    let offset = LOG_DEVICE_END + index * SLOT_LEN + SLOT_FLAGGED_OFFSET;
    let byte = data
        .get_mut(offset)
        .ok_or(error!(ShambaError::ReadingNotInWindow))?;
    *byte = 1;
    Ok(())
}

fn avg_u(sum: u32, count: u16) -> u32 {
    sum / count as u32
}

fn avg_i(sum: i32, count: u16) -> i32 {
    sum / count as i32
}