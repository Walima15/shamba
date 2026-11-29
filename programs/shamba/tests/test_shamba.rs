//! Instruction tests. They load the compiled program into LiteSVM.
//! Run them with `anchor test`, which builds `target/deploy/shamba.so` first.

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_clock::Clock,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

/// A fixed clock so timestamp checks do not depend on the machine's time.
const NOW: i64 = 1_795_910_400;

/// Lusaka, degrees * 10_000. The program truncates this to 0.001 degree.
const LUSAKA_LAT: i32 = -154_167;
const LUSAKA_LON: i32 = 282_833;

/// About 2 km north. Still inside the 10 km flag radius.
const NEAR_LAT: i32 = -153_987;

/// About 50 km north. Too far to flag.
const FAR_LAT: i32 = -149_675;

fn load_svm() -> LiteSVM {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/shamba.so"
    ));
    svm.add_program(shamba::id(), bytes).unwrap();
    let mut clock = Clock::default();
    clock.unix_timestamp = NOW;
    svm.set_sysvar(&clock);
    svm
}

fn fund(svm: &mut LiteSVM, payer: &Keypair) {
    svm.airdrop(&payer.pubkey(), 2_000_000_000).unwrap();
}

fn send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    signers: &[&Keypair],
    instruction: Instruction,
) -> Result<(), String> {
    // A fresh blockhash keeps LiteSVM from treating a repeated instruction as a
    // duplicate signature (see `flag_reading_rejects_a_second_flag`).
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let message = Message::new_with_blockhash(&[instruction], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(message), signers)
        .expect("signers cover every required signature");
    svm.send_transaction(tx)
        .map(|_| ())
        .map_err(|err| format!("{err:?}"))
}

fn assert_error(result: Result<(), String>, code: &str) {
    let err = result.expect_err("transaction should fail");
    assert!(
        err.contains(code),
        "expected error {code} in:\n{err}"
    );
}

fn network_pda() -> Pubkey {
    Pubkey::find_program_address(&[shamba::NETWORK_SEED], &shamba::id()).0
}

fn device_pda(device: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[shamba::DEVICE_SEED, device.as_ref()], &shamba::id()).0
}

fn log_pda(device: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[shamba::LOG_SEED, device.as_ref()], &shamba::id()).0
}

fn setup() -> (LiteSVM, Keypair) {
    let mut svm = load_svm();
    let authority = Keypair::new();
    fund(&mut svm, &authority);
    let ix = Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::Initialize {}.data(),
        shamba::accounts::Initialize {
            authority: authority.pubkey(),
            network: network_pda(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, &authority, &[&authority], ix).unwrap();
    (svm, authority)
}

fn register(svm: &mut LiteSVM, owner: &Keypair, device: &Keypair, lat: i32, lon: i32) {
    let ix = Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::RegisterDevice {
            device_key: device.pubkey(),
            lat_e4: lat,
            lon_e4: lon,
            sensor_type: shamba::SensorType::Combo,
        }
        .data(),
        shamba::accounts::RegisterDevice {
            owner: owner.pubkey(),
            device: device_pda(&device.pubkey()),
            reading_log: log_pda(&device.pubkey()),
            network: network_pda(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(svm, owner, &[owner], ix).unwrap();
}

fn sample(ts: i64, rain: u16, moisture: u16, temp: i16) -> shamba::ReadingSample {
    shamba::ReadingSample {
        timestamp: ts,
        rainfall_mm_x10: rain,
        soil_moisture_x10: moisture,
        temperature_c_x10: temp,
    }
}

fn submit(
    svm: &mut LiteSVM,
    payer: &Keypair,
    device: &Keypair,
    seq: u64,
    samples: Vec<shamba::ReadingSample>,
) {
    let ix = submit_ix(payer, device, seq, samples);
    send(svm, payer, &[payer, device], ix).unwrap();
}

fn submit_ix(
    payer: &Keypair,
    device: &Keypair,
    seq: u64,
    samples: Vec<shamba::ReadingSample>,
) -> Instruction {
    Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::SubmitReading { seq, samples }.data(),
        shamba::accounts::SubmitReading {
            payer: payer.pubkey(),
            device_key: device.pubkey(),
            device: device_pda(&device.pubkey()),
            reading_log: log_pda(&device.pubkey()),
            network: network_pda(),
        }
        .to_account_metas(None),
    )
}

fn flag_ix(flagger: &Keypair, suspect: &Pubkey, suspect_seq: u64, witness_seq: u64) -> Instruction {
    Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::FlagReading {
            suspect_seq,
            witness_seq,
        }
        .data(),
        shamba::accounts::FlagReading {
            flagger_key: flagger.pubkey(),
            flagger: device_pda(&flagger.pubkey()),
            flagger_log: log_pda(&flagger.pubkey()),
            suspect: device_pda(suspect),
            suspect_log: log_pda(suspect),
            network: network_pda(),
        }
        .to_account_metas(None),
    )
}

fn device_state(svm: &LiteSVM, device: &Pubkey) -> shamba::Device {
    let account = svm.get_account(&device_pda(device)).unwrap();
    let mut data: &[u8] = &account.data;
    shamba::Device::try_deserialize(&mut data).unwrap()
}

fn log_state(svm: &LiteSVM, device: &Pubkey) -> shamba::ReadingLog {
    let account = svm.get_account(&log_pda(device)).unwrap();
    let mut data: &[u8] = &account.data;
    shamba::ReadingLog::try_deserialize(&mut data).unwrap()
}

#[test]
fn initialize_sets_the_thresholds() {
    let (svm, authority) = setup();
    let account = svm.get_account(&network_pda()).unwrap();
    let mut data: &[u8] = &account.data;
    let network = shamba::Network::try_deserialize(&mut data).unwrap();
    assert_eq!(network.authority, authority.pubkey());
    assert_eq!(network.device_count, 0);
    assert_eq!(network.rainfall_threshold_x10, 50);
    assert_eq!(network.moisture_threshold_x10, 150);
    assert_eq!(network.temperature_threshold_x10, 30);
    assert_eq!(network.nearby_meters, 10_000);
}

#[test]
fn register_device_stores_the_owner_and_rounded_location() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);

    let stored = device_state(&svm, &device.pubkey());
    assert_eq!(stored.device_key, device.pubkey());
    assert_eq!(stored.owner, owner.pubkey());
    assert_eq!(stored.lat_e4, -154_160);
    assert_eq!(stored.lon_e4, 282_830);
    assert_eq!(stored.sensor_type, shamba::SensorType::Combo);
    assert_eq!(stored.uptime_points, 0);
    assert_eq!(stored.registered_at, NOW);

    let network_account = svm.get_account(&network_pda()).unwrap();
    let mut data: &[u8] = &network_account.data;
    let network = shamba::Network::try_deserialize(&mut data).unwrap();
    assert_eq!(network.device_count, 1);
}

#[test]
fn register_rejects_the_same_device_twice() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);
    let ix = Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::RegisterDevice {
            device_key: device.pubkey(),
            lat_e4: LUSAKA_LAT,
            lon_e4: LUSAKA_LON,
            sensor_type: shamba::SensorType::Combo,
        }
        .data(),
        shamba::accounts::RegisterDevice {
            owner: owner.pubkey(),
            device: device_pda(&device.pubkey()),
            reading_log: log_pda(&device.pubkey()),
            network: network_pda(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    assert!(send(&mut svm, &owner, &[&owner], ix).is_err());
}

#[test]
fn register_rejects_a_location_off_the_map() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    let ix = Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::RegisterDevice {
            device_key: device.pubkey(),
            lat_e4: 2_000_000,
            lon_e4: LUSAKA_LON,
            sensor_type: shamba::SensorType::Rainfall,
        }
        .data(),
        shamba::accounts::RegisterDevice {
            owner: owner.pubkey(),
            device: device_pda(&device.pubkey()),
            reading_log: log_pda(&device.pubkey()),
            network: network_pda(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    assert_error(send(&mut svm, &owner, &[&owner], ix), "LocationOutOfRange");
}

#[test]
fn submit_reading_stores_the_hash_summary_and_points() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);

    // 10.0 mm, 40.0%, 25.0 C, then a second sample one minute later.
    let samples = vec![sample(NOW - 60, 100, 400, 250), sample(NOW, 140, 420, 260)];
    submit(&mut svm, &owner, &device, 0, samples.clone());

    let stored = device_state(&svm, &device.pubkey());
    assert_eq!(stored.readings_submitted, 1);
    assert_eq!(stored.last_reading_at, NOW);
    assert_eq!(stored.uptime_points, 2);
    assert_eq!(stored.accuracy_points, 2);

    let log = log_state(&svm, &device.pubkey());
    let slot = log.slots[0];
    assert_eq!(slot.seq, 0);
    assert_eq!(slot.sample_count, 2);
    assert_eq!(slot.rainfall_sum_x10, 240);
    assert_eq!(slot.moisture_sum_x10, 820);
    assert_eq!(slot.temp_sum_x10, 510);
    assert_eq!(slot.flagged, 0);
    assert_eq!(slot.payload_hash, shamba::hash_samples(&samples));
}

#[test]
fn submit_rejects_a_different_device_key() {
    let (mut svm, owner) = setup();
    let device_a = Keypair::new();
    let device_b = Keypair::new();
    register(&mut svm, &owner, &device_a, LUSAKA_LAT, LUSAKA_LON);

    // B signs, but the accounts are A's. The PDA seeds will not match.
    let samples = vec![sample(NOW, 100, 400, 250)];
    let ix = Instruction::new_with_bytes(
        shamba::id(),
        &shamba::instruction::SubmitReading {
            seq: 0,
            samples,
        }
        .data(),
        shamba::accounts::SubmitReading {
            payer: owner.pubkey(),
            device_key: device_b.pubkey(),
            device: device_pda(&device_a.pubkey()),
            reading_log: log_pda(&device_a.pubkey()),
            network: network_pda(),
        }
        .to_account_metas(None),
    );
    assert!(send(&mut svm, &owner, &[&owner, &device_b], ix).is_err());
    assert_eq!(device_state(&svm, &device_a.pubkey()).readings_submitted, 0);
}

#[test]
fn submit_rejects_an_empty_batch() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);
    let ix = submit_ix(&owner, &device, 0, vec![]);
    assert_error(
        send(&mut svm, &owner, &[&owner, &device], ix),
        "BatchEmpty",
    );
}

#[test]
fn submit_rejects_the_wrong_sequence() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);
    let ix = submit_ix(&owner, &device, 3, vec![sample(NOW, 100, 400, 250)]);
    assert_error(
        send(&mut svm, &owner, &[&owner, &device], ix),
        "UnexpectedSeq",
    );
}

#[test]
fn submit_rejects_a_future_timestamp() {
    let (mut svm, owner) = setup();
    let device = Keypair::new();
    register(&mut svm, &owner, &device, LUSAKA_LAT, LUSAKA_LON);
    let ix = submit_ix(
        &owner,
        &device,
        0,
        vec![sample(NOW + 3_600, 100, 400, 250)],
    );
    assert_error(
        send(&mut svm, &owner, &[&owner, &device], ix),
        "TimestampInFuture",
    );
}

#[test]
fn flag_reading_marks_an_outlier_and_drops_accuracy_points() {
    let (mut svm, owner) = setup();
    let good = Keypair::new();
    let bad = Keypair::new();
    register(&mut svm, &owner, &good, LUSAKA_LAT, LUSAKA_LON);
    register(&mut svm, &owner, &bad, NEAR_LAT, LUSAKA_LON);

    // 10.0 mm versus 40.0 mm. The 30 mm gap is past the 5.0 mm threshold.
    submit(&mut svm, &owner, &good, 0, vec![sample(NOW, 100, 400, 250)]);
    submit(&mut svm, &owner, &bad, 0, vec![sample(NOW, 400, 400, 250)]);

    let ix = flag_ix(&good, &bad.pubkey(), 0, 0);
    send(&mut svm, &owner, &[&owner, &good], ix).unwrap();

    let bad_device = device_state(&svm, &bad.pubkey());
    assert_eq!(bad_device.readings_flagged, 1);
    assert_eq!(bad_device.uptime_points, 1);
    assert_eq!(bad_device.accuracy_points, 0);
    assert_eq!(log_state(&svm, &bad.pubkey()).slots[0].flagged, 1);
    assert_eq!(device_state(&svm, &good.pubkey()).accuracy_points, 1);
}

#[test]
fn flag_reading_rejects_a_close_reading() {
    let (mut svm, owner) = setup();
    let first = Keypair::new();
    let second = Keypair::new();
    register(&mut svm, &owner, &first, LUSAKA_LAT, LUSAKA_LON);
    register(&mut svm, &owner, &second, NEAR_LAT, LUSAKA_LON);
    // 10.0 mm versus 12.0 mm, under the 5.0 mm threshold.
    submit(&mut svm, &owner, &first, 0, vec![sample(NOW, 100, 400, 250)]);
    submit(&mut svm, &owner, &second, 0, vec![sample(NOW, 120, 420, 260)]);

    let ix = flag_ix(&first, &second.pubkey(), 0, 0);
    assert_error(send(&mut svm, &owner, &[&owner, &first], ix), "ReadingAgrees");
}

#[test]
fn flag_reading_rejects_a_device_more_than_10km_away() {
    let (mut svm, owner) = setup();
    let city = Keypair::new();
    let distant = Keypair::new();
    register(&mut svm, &owner, &city, LUSAKA_LAT, LUSAKA_LON);
    register(&mut svm, &owner, &distant, FAR_LAT, LUSAKA_LON);
    submit(&mut svm, &owner, &city, 0, vec![sample(NOW, 100, 400, 250)]);
    submit(
        &mut svm,
        &owner,
        &distant,
        0,
        vec![sample(NOW, 400, 400, 250)],
    );

    let ix = flag_ix(&city, &distant.pubkey(), 0, 0);
    assert_error(send(&mut svm, &owner, &[&owner, &city], ix), "NotNearby");
}

#[test]
fn flag_reading_rejects_a_second_flag() {
    let (mut svm, owner) = setup();
    let good = Keypair::new();
    let bad = Keypair::new();
    register(&mut svm, &owner, &good, LUSAKA_LAT, LUSAKA_LON);
    register(&mut svm, &owner, &bad, NEAR_LAT, LUSAKA_LON);
    submit(&mut svm, &owner, &good, 0, vec![sample(NOW, 100, 400, 250)]);
    submit(&mut svm, &owner, &bad, 0, vec![sample(NOW, 400, 400, 250)]);

    let ix = flag_ix(&good, &bad.pubkey(), 0, 0);
    send(&mut svm, &owner, &[&owner, &good], ix).unwrap();
    let ix = flag_ix(&good, &bad.pubkey(), 0, 0);
    assert_error(
        send(&mut svm, &owner, &[&owner, &good], ix),
        "AlreadyFlagged",
    );
}
