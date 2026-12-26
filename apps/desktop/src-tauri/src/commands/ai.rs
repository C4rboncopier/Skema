//! Built-in assistant (ADR-055/058): the user's own keys live in the OS keychain and are only ever
//! read here. All calls (model list, key test, streaming) are made from Rust; the webview names a
//! service and gets model ids and stream events, never a key. A key is only sent to the address of
//! the service it was saved for.

use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State, Url};
use url::Host;

pub const AI_STREAM_EVENT: &str = "skema://ai-stream";
use crate::KEYRING_SERVICE;
const API_VERSION: &str = "2023-06-01";
const MAX_KEY_LEN: usize = 400;

/// How a service is told who is asking.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Auth {
    None,
    AnthropicKey,
    Bearer,
    /// A server of the user's own may or may not want a key.
    OptionalBearer,
}

struct Service {
    id: &'static str,
    company: &'static str,
    base: &'static str,
    /// Only a server the user runs has an address the app may change.
    own_address: bool,
    auth: Auth,
    models: &'static str,
    chat: &'static str,
}

const fn hosted(id: &'static str, company: &'static str, base: &'static str) -> Service {
    Service {
        id,
        company,
        base,
        own_address: false,
        auth: Auth::Bearer,
        models: "/models",
        chat: "/chat/completions",
    }
}

const SERVICES: &[Service] = &[
    Service {
        id: "ollama",
        company: "Ollama",
        base: "http://127.0.0.1:11434",
        own_address: true,
        auth: Auth::None,
        models: "/api/tags",
        chat: "/api/chat",
    },
    Service {
        id: "anthropic",
        company: "Anthropic",
        base: "https://api.anthropic.com",
        own_address: false,
        auth: Auth::AnthropicKey,
        models: "/v1/models",
        chat: "/v1/messages",
    },
    hosted(
        "gemini",
        "Google",
        "https://generativelanguage.googleapis.com/v1beta/openai",
    ),
    hosted("openai", "OpenAI", "https://api.openai.com/v1"),
    // Its plain model list answers without a key, so it would not notice a wrong one.
    Service {
        models: "/models/user",
        ..hosted("openrouter", "OpenRouter", "https://openrouter.ai/api/v1")
    },
    hosted("groq", "Groq", "https://api.groq.com/openai/v1"),
    hosted("mistral", "Mistral", "https://api.mistral.ai/v1"),
    hosted("deepseek", "DeepSeek", "https://api.deepseek.com/v1"),
    Service {
        own_address: true,
        auth: Auth::OptionalBearer,
        ..hosted("custom", "the server", "http://127.0.0.1:1234/v1")
    },
];

/// What the webview asks for: a service, and the address of a server the user runs.
#[derive(Deserialize, Clone, Debug)]
pub struct Target {
    pub service: String,
    #[serde(default)]
    pub url: Option<String>,
}

/// A service with a checked address and the keychain entry its key is under.
struct Endpoint {
    service: &'static Service,
    base: String,
    key_entry: String,
}

impl std::fmt::Debug for Endpoint {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} at {}", self.service.id, self.base)
    }
}

/// This computer or the network at home, where plain http is normal.
fn is_nearby(url: &Url) -> bool {
    match url.host() {
        Some(Host::Ipv4(ip)) => ip.is_loopback() || ip.is_private(),
        Some(Host::Ipv6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00,
        Some(Host::Domain(name)) => {
            !name.contains('.') || name.ends_with(".local") || name.ends_with(".localhost")
        }
        None => false,
    }
}

fn check_address(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw.trim())
        .map_err(|_| "That is not an address. It looks like http://127.0.0.1:1234/v1.")?;
    if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
        return Err("The address has to start with http:// or https://.".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Leave the name and password out of the address.".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("Leave everything after ? or # out of the address.".into());
    }
    if url.scheme() == "http" && !is_nearby(&url) {
        return Err("A server on the internet needs an https:// address.".into());
    }
    Ok(url)
}

fn endpoint(target: &Target) -> Result<Endpoint, String> {
    let service = SERVICES
        .iter()
        .find(|s| s.id == target.service)
        .ok_or("Unknown AI service.")?;
    let own = target.url.as_deref().map(str::trim).unwrap_or("");
    if !service.own_address || own.is_empty() {
        let mut key_entry = format!("ai.{}.key", service.id);
        if service.own_address {
            key_entry = own_key_entry(service, &check_address(service.base)?);
        }
        return Ok(Endpoint {
            service,
            base: service.base.into(),
            key_entry,
        });
    }
    let url = check_address(own)?;
    Ok(Endpoint {
        service,
        base: url.as_str().trim_end_matches('/').to_string(),
        key_entry: own_key_entry(service, &url),
    })
}

/// The key of one's own server is kept per address, so a changed address never gets an old key.
fn own_key_entry(service: &Service, url: &Url) -> String {
    format!(
        "ai.{}.key@{}",
        service.id,
        url.origin().ascii_serialization()
    )
}

/// Where the keys are kept. A trait so tests use an in-memory double instead of the real keychain.
pub trait KeyStore: Send + Sync {
    fn get(&self, entry: &str) -> Result<Option<String>, String>;
    fn set(&self, entry: &str, key: &str) -> Result<(), String>;
    fn delete(&self, entry: &str) -> Result<(), String>;
}

pub struct KeychainStore;

impl KeychainStore {
    fn entry(entry: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(KEYRING_SERVICE, entry).map_err(|e| e.to_string())
    }
}

impl KeyStore for KeychainStore {
    fn get(&self, entry: &str) -> Result<Option<String>, String> {
        match Self::entry(entry)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
    fn set(&self, entry: &str, key: &str) -> Result<(), String> {
        Self::entry(entry)?
            .set_password(key)
            .map_err(|e| e.to_string())
    }
    fn delete(&self, entry: &str) -> Result<(), String> {
        match Self::entry(entry)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// Managed Tauri state: the key store and the running streams (so a stream can be cancelled).
pub struct AiState {
    store: Box<dyn KeyStore>,
    cancels: Mutex<Vec<(String, Arc<AtomicBool>)>>,
}

impl AiState {
    pub fn new(store: Box<dyn KeyStore>) -> Self {
        Self {
            store,
            cancels: Mutex::new(Vec::new()),
        }
    }
    pub fn keychain() -> Self {
        Self::new(Box::new(KeychainStore))
    }

    /// Takes a request off the list and returns its stop flag.
    fn forget(&self, request_id: &str) -> Option<Arc<AtomicBool>> {
        let mut list = self.cancels.lock().unwrap_or_else(|e| e.into_inner());
        let at = list.iter().position(|(id, _)| id == request_id)?;
        Some(list.swap_remove(at).1)
    }
}

/// The key to send, or `None` where the service does without one.
fn key_for(store: &dyn KeyStore, to: &Endpoint) -> Result<Option<String>, String> {
    if to.service.auth == Auth::None {
        return Ok(None);
    }
    let key = store.get(&to.key_entry)?.filter(|k| !k.is_empty());
    if key.is_none() && to.service.auth != Auth::OptionalBearer {
        return Err("No API key saved. Add one in Settings, under AI.".into());
    }
    Ok(key)
}

/// Accepts a pasted key: trims it and rejects anything that cannot be an API key.
pub fn validate_key(raw: &str) -> Result<String, String> {
    let key = raw.trim();
    let ok =
        !key.is_empty() && key.len() <= MAX_KEY_LEN && key.chars().all(|c| c.is_ascii_graphic());
    if ok {
        Ok(key.to_string())
    } else {
        Err("That does not look like an API key.".into())
    }
}

fn save_key(store: &dyn KeyStore, to: &Endpoint, raw: &str) -> Result<(), String> {
    store.set(&to.key_entry, &validate_key(raw)?)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub display_name: String,
    /// Whether the model can look at the project. `None` when the service does not say.
    pub tools: Option<bool>,
}

/// Reads a model list: `data[]` (Anthropic, OpenAI and the like) or `models[]` (Ollama).
pub fn parse_models(body: &Value) -> Vec<ModelInfo> {
    let has_tools = |m: &Value, field: &str| {
        m.get(field)
            .and_then(Value::as_array)
            .map(|list| list.iter().any(|v| v == "tools"))
    };
    ["data", "models"]
        .iter()
        .find_map(|key| body.get(key).and_then(Value::as_array))
        .map(|items| {
            items
                .iter()
                .filter_map(|m| {
                    let raw = m.get("id").or_else(|| m.get("name"))?.as_str()?;
                    let id = raw.strip_prefix("models/").unwrap_or(raw).to_string();
                    let display_name = ["display_name", "name"]
                        .iter()
                        .find_map(|key| m.get(key).and_then(Value::as_str))
                        .unwrap_or(&id)
                        .to_string();
                    let tools = has_tools(m, "capabilities")
                        .or_else(|| has_tools(m, "supported_parameters"));
                    Some(ModelInfo {
                        id,
                        display_name,
                        tools,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// One server-sent event: `data:` payload only (the JSON carries its own `type`).
#[derive(Default)]
pub struct SseParser {
    data: Vec<String>,
}

impl SseParser {
    /// Feed one line (without the newline). Returns a finished event's data when a blank line ends it.
    pub fn push_line(&mut self, line: &str) -> Option<String> {
        let line = line.trim_end_matches('\r');
        if line.is_empty() {
            if self.data.is_empty() {
                return None;
            }
            return Some(std::mem::take(&mut self.data).join("\n"));
        }
        if let Some(rest) = line.strip_prefix("data:") {
            self.data
                .push(rest.strip_prefix(' ').unwrap_or(rest).to_string());
        }
        None
    }
}

/// Redirects are not followed: a key must not travel on to another address.
fn agent(to: &Endpoint) -> Result<ureq::Agent, String> {
    let tls = native_tls::TlsConnector::new().map_err(|e| format!("TLS setup failed: {e}"))?;
    // A model on one's own computer may first have to be loaded from disk.
    let patience = if to.service.own_address { 600 } else { 120 };
    Ok(ureq::AgentBuilder::new()
        .tls_connector(Arc::new(tls))
        .redirects(0)
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(patience))
        .build())
}

fn authorized(request: ureq::Request, to: &Endpoint, key: Option<&str>) -> ureq::Request {
    match (to.service.auth, key) {
        (Auth::AnthropicKey, Some(key)) => request
            .set("x-api-key", key)
            .set("anthropic-version", API_VERSION),
        (Auth::Bearer | Auth::OptionalBearer, Some(key)) => {
            request.set("authorization", &format!("Bearer {key}"))
        }
        _ => request,
    }
}

/// The service's own words about what went wrong, wherever it puts them.
fn error_text(body: &Value) -> Option<String> {
    let text = [
        "/error/message",
        "/0/error/message",
        "/error",
        "/message",
        "/detail",
    ]
    .iter()
    .find_map(|path| body.pointer(path).and_then(Value::as_str))?;
    Some(text.chars().take(300).collect())
}

fn describe_status(to: &Endpoint, code: u16, body: &Value) -> String {
    let company = to.service.company;
    let said = error_text(body)
        .map(|t| format!(" It said: {t}"))
        .unwrap_or_default();
    match code {
        401 | 403 => format!("The API key was refused by {company}.{said}"),
        429 => {
            format!("The usage limit at {company} is reached. Wait a while and try again.{said}")
        }
        300..=399 => format!(
            "The address of {company} sends requests on to another one. Enter the final address."
        ),
        _ => format!("Error {code} from {company}.{said}"),
    }
}

/// Never includes the request headers.
fn describe_error(to: &Endpoint, err: ureq::Error) -> String {
    match err {
        ureq::Error::Status(code, resp) => {
            let body: Value = resp
                .into_string()
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(Value::Null);
            describe_status(to, code, &body)
        }
        ureq::Error::Transport(t) if to.service.own_address => {
            format!(
                "Could not reach {} at {}. Is it running? ({})",
                to.service.company,
                to.base,
                t.kind()
            )
        }
        ureq::Error::Transport(t) => {
            format!("Could not reach {}: {}", to.service.company, t.kind())
        }
    }
}

/// A finished request; a redirect counts as a failure.
fn answered(
    to: &Endpoint,
    result: Result<ureq::Response, ureq::Error>,
) -> Result<ureq::Response, String> {
    let resp = result.map_err(|e| describe_error(to, e))?;
    if resp.status() >= 300 {
        return Err(describe_status(to, resp.status(), &Value::Null));
    }
    Ok(resp)
}

fn list_models_with(to: &Endpoint, key: Option<&str>) -> Result<Vec<ModelInfo>, String> {
    let agent = agent(to)?;
    let mut out = Vec::new();
    let mut after: Option<String> = None;
    for _ in 0..5 {
        let mut req = agent.get(&format!("{}{}", to.base, to.service.models));
        if to.service.auth == Auth::AnthropicKey {
            req = req.query("limit", "100");
        }
        if let Some(a) = &after {
            req = req.query("after_id", a);
        }
        let text = answered(to, authorized(req, to, key).call())?
            .into_string()
            .map_err(|e| e.to_string())?;
        let body: Value = serde_json::from_str(&text)
            .map_err(|_| format!("{} did not answer with a model list.", to.base))?;
        out.extend(parse_models(&body));
        let more = body
            .get("has_more")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        after = body
            .get("last_id")
            .and_then(Value::as_str)
            .map(str::to_string);
        if !more || after.is_none() {
            break;
        }
    }
    Ok(out)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    pub has_key: bool,
}

#[tauri::command]
pub fn ai_key_status(state: State<'_, AiState>, target: Target) -> Result<KeyStatus, String> {
    let to = endpoint(&target)?;
    Ok(KeyStatus {
        has_key: to.service.auth != Auth::None
            && state
                .store
                .get(&to.key_entry)?
                .is_some_and(|k| !k.is_empty()),
    })
}

#[tauri::command]
pub fn ai_save_key(state: State<'_, AiState>, target: Target, key: String) -> Result<(), String> {
    save_key(state.store.as_ref(), &endpoint(&target)?, &key)
}

#[tauri::command]
pub fn ai_remove_key(state: State<'_, AiState>, target: Target) -> Result<(), String> {
    state.store.delete(&endpoint(&target)?.key_entry)
}

/// Lists models with the saved key. Doubles as "Test key": an error means the key was refused.
#[tauri::command]
pub async fn ai_list_models(
    state: State<'_, AiState>,
    target: Target,
) -> Result<Vec<ModelInfo>, String> {
    let to = endpoint(&target)?;
    let key = key_for(state.store.as_ref(), &to)?;
    // The HTTP call blocks; run it off the async runtime's thread.
    tauri::async_runtime::spawn_blocking(move || list_models_with(&to, key.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StreamPayload {
    request_id: String,
    /// `event` (one streamed object of the service, as JSON), `error` (message) or `done`.
    kind: &'static str,
    data: Value,
}

fn emit(app: &AppHandle, request_id: &str, kind: &'static str, data: Value) {
    let _ = app.emit(
        AI_STREAM_EVENT,
        StreamPayload {
            request_id: request_id.into(),
            kind,
            data,
        },
    );
}

/// Reads a stream of server-sent events, or of one JSON object per line (Ollama).
fn read_stream(
    reader: impl std::io::Read,
    cancel: &AtomicBool,
    mut on_event: impl FnMut(Value),
) -> Result<(), String> {
    let mut parser = SseParser::default();
    let mut give = |data: &str| {
        if let Ok(json) = serde_json::from_str::<Value>(data) {
            on_event(json);
        }
    };
    for line in BufReader::new(reader).lines() {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let line = line.map_err(|e| format!("The stream was interrupted: {e}"))?;
        if line.starts_with('{') {
            give(&line);
        } else if let Some(data) = parser.push_line(&line) {
            give(&data);
        }
    }
    // Some servers close without the last blank line.
    if let Some(data) = parser.push_line("") {
        give(&data);
    }
    Ok(())
}

fn run_stream(
    app: &AppHandle,
    to: &Endpoint,
    key: Option<&str>,
    request_id: &str,
    body: &Value,
    cancel: &AtomicBool,
) {
    let result = (|| -> Result<(), String> {
        let request = agent(to)?
            .post(&format!("{}{}", to.base, to.service.chat))
            .set("content-type", "application/json");
        let resp = answered(
            to,
            authorized(request, to, key).send_string(&body.to_string()),
        )?;
        read_stream(resp.into_reader(), cancel, |json| {
            emit(app, request_id, "event", json)
        })
    })();
    match result {
        Ok(()) => emit(app, request_id, "done", Value::Null),
        Err(message) => emit(app, request_id, "error", Value::String(message)),
    }
}

/// Starts a streaming request. `body` is in the service's own format, without `stream`; events
/// arrive on `skema://ai-stream` tagged with `request_id`. Returns as soon as it has started.
#[tauri::command]
pub fn ai_stream_message(
    app: AppHandle,
    state: State<'_, AiState>,
    request_id: String,
    target: Target,
    mut body: Value,
) -> Result<(), String> {
    let to = endpoint(&target)?;
    let key = key_for(state.store.as_ref(), &to)?;
    let object = body
        .as_object_mut()
        .ok_or("The request must be an object.")?;
    object.insert("stream".into(), Value::Bool(true));
    let cancel = Arc::new(AtomicBool::new(false));
    state
        .cancels
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push((request_id.clone(), cancel.clone()));
    std::thread::spawn(move || {
        run_stream(&app, &to, key.as_deref(), &request_id, &body, &cancel);
        app.state::<AiState>().forget(&request_id);
    });
    Ok(())
}

#[tauri::command]
pub fn ai_cancel(state: State<'_, AiState>, request_id: String) {
    if let Some(flag) = state.forget(&request_id) {
        flag.store(true, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::collections::HashMap;
    use std::sync::Mutex;

    #[derive(Default)]
    struct MemoryStore(Mutex<HashMap<String, String>>);
    impl KeyStore for MemoryStore {
        fn get(&self, entry: &str) -> Result<Option<String>, String> {
            Ok(self.0.lock().unwrap().get(entry).cloned())
        }
        fn set(&self, entry: &str, key: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(entry.into(), key.into());
            Ok(())
        }
        fn delete(&self, entry: &str) -> Result<(), String> {
            self.0.lock().unwrap().remove(entry);
            Ok(())
        }
    }

    fn at(service: &str, url: Option<&str>) -> Result<Endpoint, String> {
        endpoint(&Target {
            service: service.into(),
            url: url.map(str::to_string),
        })
    }

    #[test]
    fn saves_trims_and_removes_the_key() {
        let store = MemoryStore::default();
        let claude = at("anthropic", None).unwrap();
        assert!(key_for(&store, &claude).is_err());
        save_key(&store, &claude, "  test-key_123 \n").unwrap();
        assert_eq!(
            key_for(&store, &claude).unwrap().as_deref(),
            Some("test-key_123")
        );
        store.delete(&claude.key_entry).unwrap();
        assert!(key_for(&store, &claude).is_err());
    }

    #[test]
    fn rejects_bad_keys() {
        assert!(validate_key("").is_err());
        assert!(validate_key("has space").is_err());
        assert!(validate_key("line\r\nbreak: x").is_err());
        assert!(validate_key(&"a".repeat(MAX_KEY_LEN + 1)).is_err());
        assert_eq!(validate_key("AQ.Ab8_x-1").unwrap(), "AQ.Ab8_x-1");
    }

    #[test]
    fn a_key_stays_with_its_service_and_address() {
        let store = MemoryStore::default();
        save_key(&store, &at("openai", None).unwrap(), "one").unwrap();
        assert!(key_for(&store, &at("groq", None).unwrap()).is_err());
        // The address of a hosted service cannot be changed from the webview.
        let to = at("openai", Some("https://evil.example/v1")).unwrap();
        assert_eq!(to.base, "https://api.openai.com/v1");

        save_key(
            &store,
            &at("custom", Some("http://127.0.0.1:1234/v1")).unwrap(),
            "mine",
        )
        .unwrap();
        let same = at("custom", Some("http://127.0.0.1:1234/other/")).unwrap();
        assert_eq!(key_for(&store, &same).unwrap().as_deref(), Some("mine"));
        let other = at("custom", Some("https://evil.example/v1")).unwrap();
        assert_eq!(key_for(&store, &other).unwrap(), None);
    }

    #[test]
    fn local_services_need_no_key() {
        let store = MemoryStore::default();
        let ollama = at("ollama", None).unwrap();
        assert_eq!(ollama.base, "http://127.0.0.1:11434");
        assert_eq!(key_for(&store, &ollama).unwrap(), None);
        assert!(at("nothing", None).is_err());
    }

    #[test]
    fn checks_the_address_of_an_own_server() {
        for good in [
            "http://127.0.0.1:1234/v1/",
            "http://localhost:8080",
            "http://192.168.1.20:11434",
            "http://nas:11434",
            "http://pi.local:11434",
            "http://[::1]:11434",
            "https://models.example.com/v1",
        ] {
            assert!(at("custom", Some(good)).is_ok(), "{good}");
        }
        for bad in [
            "nonsense",
            "ftp://127.0.0.1",
            "file:///c:/x",
            "http://models.example.com/v1",
            "https://me:secret@example.com",
            "https://example.com/v1?key=1",
        ] {
            assert!(at("custom", Some(bad)).is_err(), "{bad}");
        }
        let to = at("custom", Some(" http://localhost:8080/v1/ ")).unwrap();
        assert_eq!(to.base, "http://localhost:8080/v1");
    }

    #[test]
    fn says_what_went_wrong_in_plain_words() {
        let to = at("mistral", None).unwrap();
        let text = describe_status(&to, 401, &json!({"detail":"Missing or unsupported"}));
        assert_eq!(
            text,
            "The API key was refused by Mistral. It said: Missing or unsupported"
        );
        let text = describe_status(&to, 500, &json!([{"error":{"message":"Busy"}}]));
        assert_eq!(text, "Error 500 from Mistral. It said: Busy");
        assert!(describe_status(&to, 302, &Value::Null).contains("final address"));
    }

    #[test]
    fn parses_model_lists() {
        let model = |id: &str, name: &str, tools| ModelInfo {
            id: id.into(),
            display_name: name.into(),
            tools,
        };
        let body = json!({"data":[
            {"id":"m-1","display_name":"One"},
            {"id":"models/m-2"},
            {"id":"a/b","name":"A: B","supported_parameters":["tools","seed"]},
            {"nope":1}
        ]});
        assert_eq!(
            parse_models(&body),
            vec![
                model("m-1", "One", None),
                model("m-2", "m-2", None),
                model("a/b", "A: B", Some(true)),
            ]
        );
        let body = json!({"models":[
            {"name":"qwen3:8b","capabilities":["completion","tools"]},
            {"name":"old:1b","capabilities":["completion"]}
        ]});
        assert_eq!(
            parse_models(&body),
            vec![
                model("qwen3:8b", "qwen3:8b", Some(true)),
                model("old:1b", "old:1b", Some(false)),
            ]
        );
        assert!(parse_models(&json!({})).is_empty());
    }

    #[test]
    fn reads_events_and_json_lines() {
        let read = |text: &str| {
            let mut out = Vec::new();
            read_stream(text.as_bytes(), &AtomicBool::new(false), |v| out.push(v)).unwrap();
            out
        };
        assert_eq!(
            read("data: {\"a\":1}\n\ndata: [DONE]\n\n"),
            vec![json!({"a":1})]
        );
        assert_eq!(read("data: {\"a\":1}"), vec![json!({"a":1})]);
        assert_eq!(
            read("{\"b\":1}\n{\"b\":2}\n"),
            vec![json!({"b":1}), json!({"b":2})]
        );
        let mut seen = 0;
        read_stream("{}\n{}\n".as_bytes(), &AtomicBool::new(true), |_| seen += 1).unwrap();
        assert_eq!(seen, 0);
    }

    /// Asks a running Ollama. Not part of the normal run: `cargo test ollama -- --ignored`.
    #[test]
    #[ignore]
    fn lists_the_models_of_a_running_ollama() {
        let models = list_models_with(&at("ollama", None).unwrap(), None).unwrap();
        assert!(!models.is_empty());
    }

    #[test]
    fn sse_parser_joins_events() {
        let mut p = SseParser::default();
        assert_eq!(p.push_line("event: content_block_delta"), None);
        assert_eq!(p.push_line("data: {\"a\":1}"), None);
        assert_eq!(p.push_line("").as_deref(), Some("{\"a\":1}"));
        assert_eq!(p.push_line(""), None);
        assert_eq!(p.push_line("data:{\"b\":2}\r"), None);
        assert_eq!(p.push_line("\r").as_deref(), Some("{\"b\":2}"));
    }
}
