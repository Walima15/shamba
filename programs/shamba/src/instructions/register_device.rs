use anchor_lang::prelude::*;

use crate::constants::*;
use crate::geo::{round_lat, round_lon};
use crate::state::*;

/// The owner wallet registers a sensor.
///
/// `device_key` is the sensor's public key. The sensor does not sign here.
/// Only that key can later submit readings, so registering a key you do not
/// hold does not earn points.
#[derive(Accounts)]
#[instruction(device_key: Pubkey)]
pub struct RegisterDevice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Device::INIT_SPACE,
        seeds = [DEVICE_SEED, device_key.as_ref()],
        bump
    )]
    pub device: Account<'info, Device>,
    #[account(
        init,
        payer = owner,
        space = 8 + ReadingLog::INIT_SPACE,
        seeds = [LOG_SEED, device_key.as_ref()],
        bump
    )]
    pub reading_log: Account<'info, ReadingLog>,
    #[account(
        mut,
        seeds = [NETWORK_SEED],
        bump = network.bump
    )]
    pub network: Account<'info, Network>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_device(
    ctx: Context<RegisterDevice>,
    device_key: Pubkey,
    lat_e4: i32,
    lon_e4: i32,
    sensor_type: SensorType,
) -> Result<()> {
    let lat_e4 = round_lat(lat_e4)?;
    let lon_e4 = round_lon(lon_e4)?;
    let clock = Clock::get()?;

    let device = &mut ctx.accounts.device;
    device.device_key = device_key;
    device.owner = ctx.accounts.owner.key();
    device.lat_e4 = lat_e4;
    device.lon_e4 = lon_e4;
    device.sensor_type = sensor_type;
    device.registered_at = clock.unix_timestamp;
    device.last_reading_at = 0;
    device.readings_submitted = 0;
    device.readings_flagged = 0;
    device.uptime_points = 0;
    device.accuracy_points = 0;
    device.bump = ctx.bumps.device;

    let reading_log = &mut ctx.accounts.reading_log;
    reading_log.device = device_key;
    reading_log.slots = [ReadingSlot::default(); 16];
    reading_log.bump = ctx.bumps.reading_log;

    let network = &mut ctx.accounts.network;
    network.device_count = network
        .device_count
        .checked_add(1)
        .expect("device count fits in u32");

    msg!("Device registered");
    Ok(())
}
