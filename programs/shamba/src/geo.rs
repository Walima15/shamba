use anchor_lang::prelude::*;

use crate::error::ShambaError;

/// Drop the 4th decimal place. 0.0001 degree is about 11 meters,
/// so the account does not store a precise house location.
pub fn truncate_location(value: i32) -> i32 {
    value / 10 * 10
}

pub fn round_lat(lat_e4: i32) -> Result<i32> {
    require!(
        (-900_000..=900_000).contains(&lat_e4),
        ShambaError::LocationOutOfRange
    );
    Ok(truncate_location(lat_e4))
}

pub fn round_lon(lon_e4: i32) -> Result<i32> {
    require!(
        (-1_800_000..=1_800_000).contains(&lon_e4),
        ShambaError::LocationOutOfRange
    );
    Ok(truncate_location(lon_e4))
}

/// Ground distance in meters between two rounded coordinates.
///
/// `lat` and `lon` are degrees times 10_000. One unit of latitude is about 11.1 m.
/// Longitude is shortened by cos(latitude), so 10 km means 10 km on the ground
/// around Lusaka and not only at the equator.
///
/// Differences above ~22 km return `u64::MAX`. Flagging only cares about 10 km,
/// and skipping those pairs keeps the squares inside a u64.
pub fn meters_between(lat1: i32, lon1: i32, lat2: i32, lon2: i32) -> u64 {
    let dlat = (lat1 as i64 - lat2 as i64).unsigned_abs();
    let dlon = (lon1 as i64 - lon2 as i64).unsigned_abs();
    if dlat > 2_000 || dlon > 2_000 {
        return u64::MAX;
    }

    let dlat_mm = dlat * 11_132;
    let mid_abs = ((lat1 as i64 + lat2 as i64) / 2).unsigned_abs();
    let lat_deg_sq = mid_abs * mid_abs / 100_000_000;
    let cos_e4 = (10_000i64 - (lat_deg_sq as i64) * 1_523 / 1_000).max(5_000);
    let dlon_mm = dlon * 11_132 * cos_e4 as u64 / 10_000;
    let dist_mm_sq = dlat_mm * dlat_mm + dlon_mm * dlon_mm;
    isqrt(dist_mm_sq / 1_000_000)
}

fn isqrt(n: u64) -> u64 {
    if n == 0 {
        return 0;
    }
    let mut x = n;
    let mut y = x.div_ceil(2);
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_kilometers_north_of_lusaka_is_nearby() {
        // 180 units * 11.132 m is about 2.0 km.
        let meters = meters_between(-154_160, 282_830, -153_980, 282_830);
        assert!(meters > 1_900 && meters < 2_200, "meters {meters}");
    }

    #[test]
    fn fifty_kilometers_is_not_a_neighbor() {
        let meters = meters_between(-154_160, 282_830, -149_670, 282_830);
        assert!(meters > 10_000);
    }
}
