//! Arduino libraries: the ones that come with Skema, and the ones the user adds from the Arduino
//! library index, a Git address (GitHub, GitLab, ...) or a ZIP file. arduino-cli searches and
//! installs; added libraries live in the `arduino-user/libraries` folder it uses on its own.

use std::cmp::Reverse;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::ShellExt;

use super::compile::{ensure_avr_toolchain_sync, find_bundled_arduino_libraries};

/// The index is asked for again after this long; offline, the old one still answers.
const INDEX_MAX_AGE: Duration = Duration::from_secs(24 * 3600);
const MAX_RESULTS: usize = 80;

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArduinoLibrary {
    pub name: String,
    pub version: String,
    pub author: String,
    pub sentence: String,
    pub website: String,
    pub category: String,
    /// `*`, `avr`, `esp32`, ... as the library says.
    pub architectures: Vec<String>,
    /// Comes with Skema: always there, cannot be removed.
    pub bundled: bool,
    /// Header files to put into a sketch.
    pub headers: Vec<String>,
    /// Example sketches, as paths inside the library's `examples` folder.
    pub examples: Vec<String>,
}

fn split_list(text: &str) -> Vec<String> {
    text.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

fn header_dir(lib: &Path) -> PathBuf {
    let src = lib.join("src");
    if src.is_dir() {
        src
    } else {
        lib.to_path_buf()
    }
}

fn letters(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

/// The headers a sketch includes: what the library asks for, else the one with its own name, else
/// all of them when they are few.
fn sketch_headers(lib: &Path, name: &str, includes: &str) -> Vec<String> {
    let asked = split_list(includes);
    if !asked.is_empty() {
        return asked;
    }
    let mut all: Vec<String> = fs::read_dir(header_dir(lib))
        .map(|rd| {
            rd.flatten()
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|n| n.ends_with(".h") || n.ends_with(".hpp"))
                .collect()
        })
        .unwrap_or_default();
    all.sort();
    let wanted = letters(name);
    let own: Vec<String> = all
        .iter()
        .filter(|h| {
            let stem = letters(h.rsplit_once('.').map_or(h.as_str(), |(s, _)| s));
            !stem.is_empty() && wanted.starts_with(&stem)
        })
        .max_by_key(|h| h.len())
        .cloned()
        .into_iter()
        .collect();
    if !own.is_empty() {
        own
    } else {
        all.truncate(3);
        all
    }
}

fn find_examples(dir: &Path, prefix: &str, depth: usize, out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        if path.is_dir() && depth < 4 {
            find_examples(&path, &format!("{prefix}{name}/"), depth + 1, out);
        } else if name.ends_with(".ino") {
            out.push(format!("{prefix}{name}"));
        }
    }
}

/// One library folder, or `None` when there is no library in it.
fn read_library(dir: &Path, bundled: bool) -> Option<ArduinoLibrary> {
    let folder = dir.file_name()?.to_string_lossy().to_string();
    let text = fs::read(dir.join("library.properties"))
        .map(|b| String::from_utf8_lossy(&b).to_string())
        .unwrap_or_default();
    let props: BTreeMap<&str, &str> = text
        .lines()
        .filter_map(|l| l.split_once('='))
        .map(|(k, v)| (k.trim(), v.trim()))
        .collect();
    let get = |key: &str| props.get(key).copied().unwrap_or_default().to_string();
    let name = Some(get("name"))
        .filter(|n| !n.is_empty())
        .unwrap_or(folder);
    let headers = sketch_headers(dir, &name, &get("includes"));
    if text.is_empty() && headers.is_empty() {
        return None;
    }
    let mut examples = Vec::new();
    find_examples(&dir.join("examples"), "", 0, &mut examples);
    examples.sort();
    Some(ArduinoLibrary {
        version: get("version"),
        author: strip_address(&get("author")),
        sentence: get("sentence"),
        website: get("url"),
        category: get("category"),
        architectures: split_list(&get("architectures")),
        bundled,
        headers,
        examples,
        name,
    })
}

/// `Adafruit <info@adafruit.com>` without the address.
fn strip_address(author: &str) -> String {
    let mut out = String::new();
    let mut inside = false;
    for c in author.chars() {
        match c {
            '<' => inside = true,
            '>' => inside = false,
            _ if !inside => out.push(c),
            _ => {}
        }
    }
    split_list(&out).join(", ")
}

fn library_dirs(root: &Path) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = fs::read_dir(root)
        .map(|rd| {
            rd.flatten()
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect()
        })
        .unwrap_or_default();
    dirs.sort();
    dirs
}

/// Where added libraries live.
pub(crate) fn user_libraries_dir(app: &AppHandle) -> Option<PathBuf> {
    let data = app.path().app_data_dir().ok()?;
    Some(
        data.join("toolchains")
            .join("arduino-user")
            .join("libraries"),
    )
}

/// Changes when a library is added, updated or removed, so a kept build is not used with other
/// libraries. Empty while there are none.
pub(crate) fn user_libraries_key(app: &AppHandle) -> String {
    let Some(root) = user_libraries_dir(app) else {
        return String::new();
    };
    library_dirs(&root)
        .iter()
        .map(|dir| {
            let changed = fs::metadata(dir)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_secs());
            let name = dir.file_name().unwrap_or_default().to_string_lossy();
            format!("{name}@{changed};")
        })
        .collect()
}

#[tauri::command]
pub async fn list_arduino_libraries(app: AppHandle) -> Result<Vec<ArduinoLibrary>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut found: Vec<ArduinoLibrary> = Vec::new();
        for (root, bundled) in [
            (user_libraries_dir(&app), false),
            (find_bundled_arduino_libraries(&app), true),
        ] {
            let Some(root) = root else { continue };
            for lib in library_dirs(&root)
                .iter()
                .filter_map(|d| read_library(d, bundled))
            {
                // An added copy of a built-in library is the one arduino-cli uses.
                if !found.iter().any(|f| f.name == lib.name) {
                    found.push(lib);
                }
            }
        }
        found.sort_by_key(|l| l.name.to_lowercase());
        found
    })
    .await
    .map_err(|e| format!("Reading the libraries failed: {e}"))
}

async fn cli(app: &AppHandle, args: &[&str]) -> Result<String, String> {
    let handle = app.clone();
    let (_, cfg) = tauri::async_runtime::spawn_blocking(move || ensure_avr_toolchain_sync(&handle))
        .await
        .map_err(|e| format!("Toolchain setup task failed: {e}"))??;
    let cfg = cfg.to_string_lossy().to_string();
    let mut all = vec!["--config-file", cfg.as_str()];
    all.extend_from_slice(args);
    let out = app
        .shell()
        .sidecar("arduino-cli")
        .map_err(|e| format!("Failed to locate arduino-cli: {e}"))?
        // Needed for Git addresses and ZIP files. A library only runs inside a simulated board.
        .env("ARDUINO_LIBRARY_ENABLE_UNSAFE_INSTALL", "true")
        .args(all)
        .output()
        .await
        .map_err(|e| format!("Failed to run arduino-cli: {e}"))?;
    if out.status.success() {
        return Ok(String::from_utf8_lossy(&out.stdout).to_string());
    }
    let text = String::from_utf8_lossy(&out.stderr).trim().to_string();
    Err(plain_error(&text))
}

/// The last line arduino-cli says is the reason; the ones before are progress.
fn plain_error(text: &str) -> String {
    let lower = text.to_lowercase();
    if [
        "no such host",
        "dial tcp",
        "connection refused",
        "timeout",
        "network is unreachable",
    ]
    .iter()
    .any(|s| lower.contains(s))
    {
        return "There is no connection to the library server. Check the internet and try again."
            .to_string();
    }
    text.lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("The Arduino tool stopped without saying why.")
        .to_string()
}

fn index_is_old(app: &AppHandle) -> bool {
    let Ok(data) = super::toolchain_dirs::arduino_data_dir(app) else {
        return true;
    };
    fs::metadata(data.join("library_index.json"))
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .is_none_or(|age| age > INDEX_MAX_AGE)
}

#[derive(Deserialize)]
struct SearchOutput {
    #[serde(default)]
    libraries: Vec<SearchHit>,
}

#[derive(Deserialize)]
struct SearchHit {
    name: String,
    latest: Option<SearchRelease>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct SearchRelease {
    author: String,
    version: String,
    sentence: String,
    website: String,
    category: String,
    architectures: Vec<String>,
    types: Vec<String>,
    provides_includes: Vec<String>,
}

/// Best first: the exact name, a name that starts with the words, a name that has them, and among
/// equals the ones Arduino or a chip maker looks after.
fn rank_results(json: &str, query: &str) -> Result<Vec<ArduinoLibrary>, String> {
    let output: SearchOutput = serde_json::from_str(json)
        .map_err(|e| format!("The search answer is not readable: {e}"))?;
    let wanted = letters(query);
    let mut hits: Vec<(Reverse<u8>, String, ArduinoLibrary)> = output
        .libraries
        .into_iter()
        .filter_map(|hit| {
            let r = hit.latest?;
            let name = letters(&hit.name);
            let mut score = match () {
                _ if name == wanted => 12,
                _ if name.starts_with(&wanted) => 6,
                _ if name.contains(&wanted) => 4,
                _ => 0,
            };
            if r.types.iter().any(|t| t != "Contributed") {
                score += 3;
            }
            if hit.name.starts_with("Adafruit") || hit.name.starts_with("SparkFun") {
                score += 2;
            }
            Some((
                Reverse(score),
                hit.name.to_lowercase(),
                ArduinoLibrary {
                    name: hit.name,
                    version: r.version,
                    author: strip_address(&r.author),
                    sentence: r.sentence,
                    website: r.website,
                    category: r.category,
                    architectures: r.architectures,
                    headers: r.provides_includes,
                    ..Default::default()
                },
            ))
        })
        .collect();
    hits.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    Ok(hits.into_iter().take(MAX_RESULTS).map(|h| h.2).collect())
}

#[tauri::command]
pub async fn search_arduino_libraries(
    app: AppHandle,
    query: String,
) -> Result<Vec<ArduinoLibrary>, String> {
    let words: String = query
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.is_empty() {
        return Ok(Vec::new());
    }
    if index_is_old(&app) {
        let updated = cli(&app, &["lib", "update-index"]).await;
        let data = super::toolchain_dirs::arduino_data_dir(&app)?;
        if let (Err(e), false) = (updated, data.join("library_index.json").is_file()) {
            return Err(e);
        }
    }
    let json = cli(
        &app,
        &[
            "lib",
            "search",
            &words,
            "--format",
            "json",
            "--omit-releases-details",
        ],
    )
    .await?;
    rank_results(&json, &words)
}

/// A name from the index: never an option for arduino-cli.
fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 120
        && !name.starts_with('-')
        && !name.chars().any(|c| c.is_control() || "\\/@\"".contains(c))
}

/// `https://` addresses of a repository only; `github.com/user/repo` and page addresses inside a
/// repository are turned into the address of the repository.
pub fn repository_address(text: &str) -> Result<String, String> {
    let wrong = || {
        "That is not the address of a repository. It looks like https://github.com/name/library."
            .to_string()
    };
    let rest = text.trim().trim_end_matches('/');
    let rest = rest.strip_prefix("https://").unwrap_or(rest);
    if rest.contains("://") || rest.contains(['@', '?', '#', '\\', ' ']) {
        return Err(wrong());
    }
    let mut parts = rest.split('/');
    let host = parts.next().unwrap_or_default().to_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host);
    let ok_host = host.contains('.')
        && !host.starts_with('-')
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && host
            .rsplit('.')
            .next()
            .is_some_and(|t| t.chars().any(|c| c.is_ascii_alphabetic()));
    let path: Vec<&str> = parts.filter(|p| !p.is_empty()).collect();
    if !ok_host || path.len() < 2 || path.iter().any(|p| p.starts_with(['.', '-'])) {
        return Err(wrong());
    }
    let keep = if matches!(host, "github.com" | "codeberg.org" | "bitbucket.org") {
        2
    } else {
        path.iter()
            .position(|p| *p == "tree" || *p == "blob")
            .unwrap_or(path.len())
    };
    Ok(format!(
        "https://{host}/{}",
        path[..keep.min(path.len())].join("/")
    ))
}

#[tauri::command]
pub async fn install_arduino_library(app: AppHandle, name: String) -> Result<(), String> {
    if !valid_name(&name) {
        return Err("That is not a library name.".to_string());
    }
    cli(&app, &["lib", "install", &name]).await.map(|_| ())
}

/// `address`: a repository, or the full path of a ZIP file the user picked.
#[tauri::command]
pub async fn add_arduino_library(app: AppHandle, address: String) -> Result<(), String> {
    let is_zip = Path::new(&address).is_absolute() && address.to_lowercase().ends_with(".zip");
    if is_zip {
        return cli(&app, &["lib", "install", "--zip-path", &address])
            .await
            .map(|_| ());
    }
    let url = repository_address(&address)?;
    cli(&app, &["lib", "install", "--git-url", &url])
        .await
        .map(|_| ())
}

#[tauri::command]
pub async fn remove_arduino_library(app: AppHandle, name: String) -> Result<(), String> {
    if !valid_name(&name) {
        return Err("That is not a library name.".to_string());
    }
    cli(&app, &["lib", "uninstall", &name]).await.map(|_| ())
}

fn is_plain_relative(path: &Path) -> bool {
    path.components().all(|c| matches!(c, Component::Normal(_)))
}

/// The code of one example sketch, by the library's name and the path `examples` lists.
#[tauri::command]
pub async fn read_library_example(
    app: AppHandle,
    name: String,
    example: String,
) -> Result<String, String> {
    let rel = PathBuf::from(&example);
    if !is_plain_relative(&rel) || !example.ends_with(".ino") {
        return Err("That is not an example sketch.".to_string());
    }
    let roots = [
        user_libraries_dir(&app),
        find_bundled_arduino_libraries(&app),
    ];
    for root in roots.into_iter().flatten() {
        for dir in library_dirs(&root) {
            if read_library(&dir, false).is_some_and(|l| l.name == name) {
                return fs::read(dir.join("examples").join(&rel))
                    .map(|b| String::from_utf8_lossy(&b).to_string())
                    .map_err(|e| format!("The example could not be read: {e}"));
            }
        }
    }
    Err("That library is not installed.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bundled() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/arduino-libraries")
    }

    #[test]
    fn reads_the_libraries_that_come_with_skema() {
        let libs: Vec<ArduinoLibrary> = library_dirs(&bundled())
            .iter()
            .filter_map(|d| read_library(d, true))
            .collect();
        assert!(libs.len() >= 14);
        let dht = libs
            .iter()
            .find(|l| l.name == "DHT sensor library")
            .unwrap();
        assert_eq!(dht.headers, ["DHT.h"]);
        assert!(!dht.author.contains('@'));
        assert!(libs
            .iter()
            .all(|l| !l.headers.is_empty() && !l.version.is_empty()));
    }

    #[test]
    fn puts_the_library_people_mean_first() {
        let hit = |name: &str, kind: &str| {
            format!(
                r#"{{"name":"{name}","latest":{{"version":"1.0.0","author":"A <a@b.c>","types":["{kind}"]}}}}"#
            )
        };
        let json = format!(
            r#"{{"libraries":[{},{},{}]}}"#,
            hit("Weather BME280 tools", "Contributed"),
            hit("BME280", "Contributed"),
            hit("Adafruit BME280 Library", "Recommended")
        );
        let names: Vec<String> = rank_results(&json, "bme280")
            .unwrap()
            .into_iter()
            .map(|l| l.name)
            .collect();
        assert_eq!(
            names,
            ["BME280", "Adafruit BME280 Library", "Weather BME280 tools"]
        );
        assert!(rank_results("{}", "x").unwrap().is_empty());
        assert!(rank_results("oops", "x").is_err());
    }

    #[test]
    fn takes_repository_addresses_and_nothing_else() {
        for ok in [
            "https://github.com/olikraus/U8g2_Arduino",
            "github.com/olikraus/U8g2_Arduino/",
            "https://www.github.com/olikraus/U8g2_Arduino/tree/master/src",
        ] {
            assert_eq!(
                repository_address(ok).unwrap(),
                "https://github.com/olikraus/U8g2_Arduino"
            );
        }
        assert_eq!(
            repository_address("https://gitlab.com/group/sub/lib").unwrap(),
            "https://gitlab.com/group/sub/lib"
        );
        for bad in [
            "",
            "github.com",
            "https://github.com/onlyname",
            "http://github.com/a/b",
            "file:///c:/x/y",
            "git@github.com:a/b",
            "--upload-pack/x/y",
            "https://user:pw@github.com/a/b",
            "C:\\libs\\x",
            "https://127.0.0.1/a/b",
            "https://github.com/../etc",
        ] {
            assert!(repository_address(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn names_and_example_paths_stay_what_they_are() {
        assert!(valid_name("Adafruit BME280 Library"));
        for bad in ["", "--all", "a/b", "x@1.0", "a\\b"] {
            assert!(!valid_name(bad), "{bad}");
        }
        assert!(is_plain_relative(Path::new("Blink/Blink.ino")));
        assert!(!is_plain_relative(Path::new("../../secret.ino")));
        assert!(!is_plain_relative(Path::new("/etc/x.ino")));
    }

    #[test]
    fn says_in_plain_words_when_there_is_no_internet() {
        assert!(
            plain_error("Downloading...\nError: dial tcp: lookup x: no such host")
                .contains("no connection")
        );
        assert_eq!(
            plain_error("a\nLibrary X not found\n"),
            "Library X not found"
        );
    }
}
