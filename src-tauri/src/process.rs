use std::{
    io::{Read, Seek, Write},
    process::{Command, ExitStatus, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
// File-backed output avoids blocking on a full pipe while the supervisor tracks deadlines.
pub fn run(
    mut cmd: Command,
    input: Option<&str>,
    seconds: u64,
    cancel: Option<&AtomicBool>,
) -> Result<(ExitStatus, String), String> {
    let mut output = tempfile::tempfile().map_err(|e| e.to_string())?;
    cmd.stdout(output.try_clone().map_err(|e| e.to_string())?)
        .stderr(Stdio::null());
    cmd.stdin(if input.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    });
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        let data = input.unwrap_or_default().to_owned();
        std::thread::spawn(move || {
            let _ = stdin.write_all(data.as_bytes());
        });
    }
    let start = Instant::now();
    loop {
        let stopped = cancel.is_some_and(|v| v.load(Ordering::Acquire));
        if stopped || start.elapsed() >= Duration::from_secs(seconds) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(if stopped { "Cancelled" } else { "Timed out" }.into());
        }
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            let mut s = String::new();
            output.rewind().map_err(|e| e.to_string())?;
            output
                .take(32 * 1024 * 1024 + 1)
                .read_to_string(&mut s)
                .map_err(|_| "Invalid output")?;
            if s.len() > 32 * 1024 * 1024 {
                return Err("Output too large".into());
            }
            return Ok((status, s));
        }
        std::thread::sleep(Duration::from_millis(30));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cancellation_and_timeout_end_the_child() {
        let mut cmd = Command::new("/bin/sleep");
        cmd.arg("3");
        assert_eq!(
            run(cmd, None, 10, Some(&AtomicBool::new(true))).unwrap_err(),
            "Cancelled"
        );
        let mut cmd = Command::new("/bin/sleep");
        cmd.arg("3");
        assert_eq!(run(cmd, None, 0, None).unwrap_err(), "Timed out");
    }
}
