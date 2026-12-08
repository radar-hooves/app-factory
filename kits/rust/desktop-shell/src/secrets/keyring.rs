use std::io;

/// A keyring failure's message names the operation, never the value.
fn keyring_entry(service: &str, key: &str) -> io::Result<keyring::Entry> {
    keyring::Entry::new(service, key)
        .map_err(|e| io::Error::other(format!("failed to access the keyring: {e}")))
}

pub(super) fn get(service: &str, key: &str) -> io::Result<Option<String>> {
    match keyring_entry(service, key)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(io::Error::other(format!(
            "failed to load keyring entry '{key}': {e}"
        ))),
    }
}

pub(super) fn set(service: &str, key: &str, value: &str) -> io::Result<()> {
    keyring_entry(service, key)?
        .set_password(value)
        .map_err(|e| io::Error::other(format!("failed to store keyring entry '{key}': {e}")))
}

pub(super) fn delete(service: &str, key: &str) -> io::Result<()> {
    match keyring_entry(service, key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(io::Error::other(format!(
            "failed to delete keyring entry '{key}': {e}"
        ))),
    }
}
