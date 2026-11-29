use anchor_lang::prelude::*;

#[error_code]
pub enum ShambaError {
    #[msg("Latitude or longitude is outside the valid range")]
    LocationOutOfRange,
    #[msg("A reading batch must contain at least one sample")]
    BatchEmpty,
    #[msg("A reading batch is larger than the program allows")]
    BatchTooLarge,
    #[msg("Sample timestamps in a batch must increase")]
    TimestampsNotOrdered,
    #[msg("This batch covers more than one hour")]
    BatchTooLong,
    #[msg("A sample timestamp is too far in the future")]
    TimestampInFuture,
    #[msg("A sample timestamp is older than two hours")]
    TimestampTooOld,
    #[msg("This batch is older than the device's latest reading")]
    StaleReading,
    #[msg("Rainfall, moisture, or temperature is outside a physical range")]
    ReadingOutOfRange,
    #[msg("The batch sequence does not match this device's next batch")]
    UnexpectedSeq,
    #[msg("That reading is no longer in the device's recent log")]
    ReadingNotInWindow,
    #[msg("This reading was already flagged")]
    AlreadyFlagged,
    #[msg("A device cannot flag its own reading")]
    SameDevice,
    #[msg("The witness reading is already flagged, so it cannot be the reference")]
    WitnessFlagged,
    #[msg("The two readings are too far apart in time")]
    TimeTooFarApart,
    #[msg("The witness device is more than 10 km away")]
    NotNearby,
    #[msg("The reading is within the disagreement threshold")]
    ReadingAgrees,
}
