use anchor_lang::prelude::*;

use crate::constants::*;
use crate::state::*;

/// Creates the single network account. Run this once per deployment.
#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Network::INIT_SPACE,
        seeds = [NETWORK_SEED],
        bump
    )]
    pub network: Account<'info, Network>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>) -> Result<()> {
    let network = &mut ctx.accounts.network;
    network.authority = ctx.accounts.authority.key();
    network.device_count = 0;
    network.reading_count = 0;
    network.rainfall_threshold_x10 = RAINFALL_THRESHOLD_X10;
    network.moisture_threshold_x10 = MOISTURE_THRESHOLD_X10;
    network.temperature_threshold_x10 = TEMPERATURE_THRESHOLD_X10;
    network.nearby_meters = NEARBY_METERS;
    network.bump = ctx.bumps.network;
    msg!("Shamba network initialized");
    Ok(())
}
