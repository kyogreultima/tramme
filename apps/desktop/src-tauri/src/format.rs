// The Tramme project format, version 1, as far as the desktop storage needs
// it: a Rust port of the stable parts of packages/project/src/format.ts
// (manifest, paths, mime, ids, a fresh project). The meaning of the document
// stays checked by the editor, where it runs — this side only parses JSON.

use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

pub const PROJECT_FORMAT: &str = "tramme-project/1";
pub const MANIFEST: &str = "tramme.json";
pub const DOCUMENT: &str = "document.tramme.json";
pub const CHAT: &str = ".tramme/chat.json";
pub const CHATS: &str = ".tramme/chats/";
pub const CHAT_INDEX: &str = ".tramme/chats/index.json";

/// limits for one project (packages/project/src/format.ts, LIMITS)
pub const LIMITS: Limits = Limits {
    file: 95 * 1024 * 1024,
    media: 4 * 1024 * 1024 * 1024u64,
    part: 32 * 1024 * 1024,
    archive: 2 * 1024 * 1024 * 1024u64,
    files: 2000,
};

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Limits {
    pub file: u64,
    pub media: u64,
    pub part: u64,
    pub archive: u64,
    pub files: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    pub format: String,
    pub id: String,
    pub name: String,
    pub created: String,
    pub modified: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
    /// offered on the home screen as one of the person's templates (plan S2.3)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub template: Option<bool>,
    /// how the person files it (plan S3): a folder, some tags, a favourite
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub favorite: Option<bool>,
    /// in the trash since then (plan S4): out of the list, erased after TRASH_DAYS
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trashed: Option<String>,
}

/// how long a project stays in the trash before it is erased (plan S4), as in packages/project
pub const TRASH_DAYS: i64 = 30;

/// true when a project has been in the trash long enough to be erased
pub fn trash_expired(m: &Manifest, now: chrono::DateTime<chrono::Utc>) -> bool {
    match m.trashed.as_deref().and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok()) {
        Some(at) => now.signed_duration_since(at.with_timezone(&chrono::Utc)) >= chrono::Duration::days(TRASH_DAYS),
        None => false,
    }
}

/// the limits of how a project is filed (plan S3), as in packages/project
pub const FOLDER_MAX: usize = 80;
pub const TAG_MAX: usize = 40;
pub const TAGS_MAX: usize = 12;

/// a folder's name trimmed, its spaces folded; None when it says nothing or is too long
pub fn folder_name(v: &str) -> Option<String> {
    let s = v.split_whitespace().collect::<Vec<_>>().join(" ");
    (!s.is_empty() && s.chars().count() <= FOLDER_MAX).then_some(s)
}

/// tags trimmed, without doubles whatever their case, within the limits; None when one is empty or too long
pub fn tag_list(v: &[String]) -> Option<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for x in v {
        let s = x.split_whitespace().collect::<Vec<_>>().join(" ");
        if s.is_empty() || s.chars().count() > TAG_MAX {
            return None;
        }
        if !out.iter().any(|o| o.to_lowercase() == s.to_lowercase()) {
            out.push(s);
        }
    }
    (out.len() <= TAGS_MAX).then_some(out)
}

const ID: fn(&str) -> bool = |id| {
    let mut chars = id.chars();
    match chars.next() {
        Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit() => {}
        _ => return false,
    }
    (3..=64).contains(&id.len())
        && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
};

pub fn valid_id(id: &str) -> bool {
    ID(id)
}

/// a conversation file, or the index of conversations
pub fn is_chat_path(path: &str) -> bool {
    if path == CHAT {
        return true;
    }
    if path == CHAT_INDEX {
        return true;
    }
    let Some(rest) = path.strip_prefix(CHATS) else { return false };
    let Some(name) = rest.strip_suffix(".json") else { return false };
    (1..=64).contains(&name.len())
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

const EXT: [(&str, &[&str]); 5] = [
    (
        "assets",
        &[
            "png", "jpg", "jpeg", "webp", "gif", "avif", "svg", "ttf", "otf", "woff", "woff2",
            "wav", "mp3", "ogg", "m4a", "flac", "opus", "oga", "aac", "m4b", "weba", "mp4", "m4v",
            "webm", "mov", "mkv", "ts", "mts", "m2ts", "glb", "gltf",
            "js", "mjs", "json", "cube", "pdf", "md", "markdown", "csv", "tsv", "xlsx", "ods",
            "gpx", "kml", "geojson", "osm",
        ],
    ),
    ("plugins", &["js", "mjs"]),
    (
        "scenes",
        &[
            "html", "css", "js", "mjs", "json", "txt", "svg", "png", "jpg", "jpeg", "webp", "gif",
            "avif", "woff", "woff2", "ttf", "otf", "glb", "gltf", "bin", "mp4", "webm", "wav", "mp3",
            "ogg",
        ],
    ),
    ("renders", &["mp4", "webm", "mov", "gif", "png", "zip", "json", "svg", "wav"]),
    ("versions", &["json", "webp"]),
];

pub fn mime_of(path: &str) -> &'static str {
    match extension(path).as_str() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "pdf" => "application/pdf",
        "md" | "markdown" => "text/markdown; charset=utf-8",
        "cube" => "text/plain; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "tsv" => "text/tab-separated-values; charset=utf-8",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ods" => "application/vnd.oasis.opendocument.spreadsheet",
        "gpx" => "application/gpx+xml",
        "kml" => "application/vnd.google-earth.kml+xml",
        "geojson" => "application/geo+json",
        "osm" => "application/vnd.openstreetmap.data+xml",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "m4a" | "m4b" => "audio/mp4",
        "opus" | "oga" => "audio/ogg",
        "aac" => "audio/aac",
        "weba" => "audio/webm",
        "ts" | "mts" | "m2ts" => "video/mp2t",
        "flac" => "audio/flac",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "zip" => "application/zip",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        _ => "application/octet-stream",
    }
}

/// the extension as the TypeScript code sees it: lower case (mimeOf, /i regexes)
fn extension(path: &str) -> String {
    match path.rsplit_once('.') {
        Some((_, e)) if !e.is_empty() => e.to_lowercase(),
        _ => String::new(),
    }
}

/// why a path cannot be a file of a project, or None when it can
fn is_scene_id(id: &str) -> bool {
    let mut chars = id.chars();
    id.len() <= 64
        && chars.next().is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn path_issue(path: &str) -> Option<String> {
    if path.is_empty() || path.len() > 300 {
        return Some("empty or too long path".into());
    }
    if path.starts_with('/') || path.contains('\\') || has_scheme(path) {
        return Some("absolute path not allowed".into());
    }
    let parts: Vec<&str> = path.split('/').collect();
    if parts.iter().any(|p| p.is_empty() || *p == "." || *p == "..") {
        return Some("invalid path".into());
    }
    if parts.iter().any(|p| {
        p.chars().any(|c| (c as u32) <= 0x1f || "<>:\"|?*".contains(c))
    }) {
        return Some("forbidden character in the path".into());
    }
    if path == MANIFEST || path == DOCUMENT || is_chat_path(path) {
        return None;
    }
    if is_thumbnail(path) {
        return None;
    }
    // a web scene is a folder of its own: scenes/<id>/<file>, the id a lowercase slug
    if parts[0] == "scenes" && (parts.len() < 3 || !is_scene_id(parts[1])) {
        return Some("invalid scene folder".into());
    }
    let Some((place, allowed)) = EXT.iter().find(|(p, _)| *p == parts[0]) else {
        return Some("location not allowed by the format (assets/, plugins/, scenes/, renders/, versions/)".into());
    };
    if parts.len() < 2 {
        return Some("location not allowed by the format (assets/, plugins/, scenes/, renders/, versions/)".into());
    }
    let ext = extension(path);
    if allowed.contains(&ext.as_str()) {
        None
    } else {
        Some(format!("extension .{ext} not allowed in {place}/"))
    }
}

fn is_thumbnail(path: &str) -> bool {
    matches!(path, "thumbnail.webp" | "thumbnail.png" | "thumbnail.jpg")
}

/// `/^[a-z]+:/i` — a scheme prefix makes a path absolute
fn has_scheme(path: &str) -> bool {
    match path.find(':') {
        Some(0) => false,
        Some(n) => path[..n].chars().all(|c| c.is_ascii_alphabetic()),
        None => false,
    }
}

/// a sound or a video of the project: large, sent in parts on the web
/// (`/^(assets|renders)\/.+\.(wav|…)$/i`) — the multipart uploads (which use it)
/// are not wired in the desktop app yet
#[allow(dead_code)]
pub fn is_media(path: &str) -> bool {
    let Some(rest) = path.strip_prefix("assets/").or_else(|| path.strip_prefix("renders/")) else {
        return false;
    };
    match rest.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => {
            let ext = ext.to_lowercase();
            // a 3D model (.glb) too, under assets/ only, as the web format says
            matches!(ext.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "flac" | "opus" | "oga" | "aac"
                | "m4b" | "weba" | "mp4" | "m4v" | "webm" | "mov" | "mkv" | "ts" | "mts" | "m2ts")
                || (ext == "glb" && path.starts_with("assets/"))
        }
        _ => false,
    }
}

/// the largest size admitted for a file at this path
#[allow(dead_code)]
pub fn max_size(path: &str) -> u64 {
    if is_media(path) { LIMITS.media } else { LIMITS.file }
}

/// a fresh id: readable from the name, unique enough for one person's projects
pub fn new_id(name: &str) -> String {
    let lowered: String = name
        .nfd()
        .filter(|c| {
            let u = *c as u32;
            !(0x0300..=0x036F).contains(&u)
        })
        .collect::<String>()
        .to_lowercase();
    let mut base: String = lowered
        .chars()
        .map(|c| if c.is_ascii_lowercase() || c.is_ascii_digit() { c } else { '-' })
        .collect();
    base = base.trim_matches('-').to_string();
    let base: String = base.chars().take(40).collect();
    let base = if base.chars().count() < 3 { "project" } else { base.as_str() };
    const DIGITS: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let suffix: String = (0..6).map(|_| DIGITS[rand::random_range(0..36)] as char).collect();
    format!("{base}-{suffix}")
}

/// manifest and document of a new, empty project (newProject in format.ts)
pub fn new_project(
    name: &str,
    width: i64,
    height: i64,
    fps: i64,
    duration: f64,
    id: &str,
) -> (Manifest, serde_json::Value) {
    let now = now_iso();
    let manifest = Manifest {
        format: PROJECT_FORMAT.into(),
        id: id.into(),
        name: name.into(),
        created: now.clone(),
        modified: now,
        width: Some(width),
        height: Some(height),
        duration: Some(duration),
        thumbnail: None,
        app: Some("tramme".into()),
        template: None,
        folder: None,
        tags: None,
        favorite: None,
        trashed: None,
    };
    let doc = serde_json::json!({
        "schema": "tramme/1",
        "meta": { "title": name },
        "tokens": {
            "background": { "type": "color", "value": "#0E0F12" },
            "text": { "type": "color", "value": "#F4F5F7" },
            "accent": { "type": "color", "value": "#2EC4B6" },
            "smooth": { "type": "ease", "value": [0.42, 0, 0.58, 1] },
            "snappy": { "type": "ease", "value": [0.16, 1, 0.3, 1] },
        },
        "assets": {},
        "root": "main",
        "compositions": {
            "main": {
                "name": name,
                "width": width,
                "height": height,
                "fps": fps,
                "duration": duration,
                "background": "@background",
                "motionBlur": { "samples": 8, "shutter": 0.5 },
                "layers": {},
                "order": [],
            },
        },
    });
    (manifest, doc)
}

/// the manifest as JSON, exactly like the Worker writes it
pub fn manifest_json(m: &Manifest) -> String {
    let mut s = serde_json::to_string_pretty(m).unwrap();
    s.push('\n');
    s
}

/// the manifest read back: today's format only (a legacy project is upgraded
/// by the editor when its archive is imported, never on disk here)
pub fn parse_manifest(data: &[u8]) -> Result<Manifest, String> {
    let text = std::str::from_utf8(data).map_err(|_| "manifest is not UTF-8".to_string())?;
    let m: Manifest = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if m.format != PROJECT_FORMAT {
        return Err(format!("unknown project format: {}", m.format));
    }
    if !valid_id(&m.id) {
        return Err("invalid project id".into());
    }
    if m.name.is_empty() || m.name.chars().count() > 200 {
        return Err("invalid project name".into());
    }
    Ok(m)
}

/// an ISO date like the editor's `new Date().toISOString()`
pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// a file's modification date, as the API sends it
pub fn iso_of(mtime: std::time::SystemTime) -> String {
    let t: chrono::DateTime<chrono::Utc> = mtime.into();
    t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn path_issue_matches_the_typescript_rules() {
        assert!(path_issue("").is_some());
        assert!(path_issue("/etc/passwd").is_some());
        assert!(path_issue("assets\\x.png").is_some());
        assert!(path_issue("https://x/y.png").is_some());
        assert!(path_issue("assets/../secret.png").is_some());
        assert!(path_issue("assets//x.png").is_some());
        assert!(path_issue("tramme.json").is_none());
        assert!(path_issue("document.tramme.json").is_none());
        assert!(path_issue(".tramme/chat.json").is_none());
        assert!(path_issue(".tramme/chats/abc-1.json").is_none());
        assert!(path_issue(".tramme/chats/BAD.json").is_some());
        assert!(path_issue("thumbnail.webp").is_none());
        assert!(path_issue("thumbnail.txt").is_some());
        assert!(path_issue("assets/images/x.png").is_none());
        assert!(path_issue("assets/x.exe").is_some());
        assert!(path_issue("plugins/tool.mjs").is_none());
        assert!(path_issue("plugins/tool.wasm").is_some());
        assert!(path_issue("scenes/title/scene.json").is_none());
        assert!(path_issue("scenes/title/fonts/a.woff2").is_none());
        assert!(path_issue("scenes/title/x.exe").is_some());
        assert!(path_issue("scenes/scene.json").is_some());
        assert!(path_issue("scenes/Title/scene.json").is_some());
        assert!(path_issue("scenes/-a/scene.json").is_some());
        assert!(path_issue("renders/x.mp4").is_none());
        assert!(path_issue("renders/x.svg").is_none());
        assert!(path_issue("renders/renders/x.png").is_none());
        assert!(path_issue("versions/index.json").is_none());
        assert!(path_issue("versions/2026-11-24T17-23-30-102Z.json").is_none());
        assert!(path_issue("versions/../document.tramme.json").is_some());
        assert!(path_issue("versions/snapshot.js").is_some());
        assert!(path_issue("elsewhere/x.png").is_some());
        assert!(path_issue("assets").is_some());
    }

    #[test]
    fn ids_read_from_the_name() {
        assert!(new_id("Mon Projet Été!").starts_with("mon-projet-ete-"));
        assert!(new_id("ab").starts_with("project-"));
        let id = new_id("x");
        assert!(valid_id(&id), "{id}");
    }

    #[test]
    fn valid_ids_only() {
        assert!(valid_id("abc"));
        assert!(valid_id("a1-b2"));
        assert!(!valid_id("ab"));
        assert!(!valid_id("Abc"));
        assert!(!valid_id("abc_def"));
        assert!(!valid_id("-abc"));
    }

    #[test]
    fn media_and_sizes() {
        assert!(is_media("assets/video/x.mp4"));
        assert!(is_media("assets/x.mp4"));
        assert!(is_media("renders/X.MP4"));
        assert!(!is_media("assets/.mp4"));
        assert!(!is_media("assets/images/x.png"));
        assert!(!is_media("assets/fonts/x.wav.txt"));
        assert_eq!(max_size("assets/images/x.png"), LIMITS.file);
        assert_eq!(max_size("assets/video/x.mp4"), LIMITS.media);
    }

    #[test]
    fn mime_of_the_known_extensions() {
        assert_eq!(mime_of("document.tramme.json"), "application/json; charset=utf-8");
        assert_eq!(mime_of("assets/images/x.svg"), "image/svg+xml");
        assert_eq!(mime_of("assets/fonts/x.woff2"), "font/woff2");
        assert_eq!(mime_of("assets/sources/x.pdf"), "application/pdf");
        assert_eq!(mime_of("assets/sources/README.MD"), "text/markdown; charset=utf-8");
        assert_eq!(mime_of("x.unknown"), "application/octet-stream");
    }

    #[test]
    fn markdown_is_a_file_of_assets() {
        assert_eq!(path_issue("assets/sources/README.md"), None);
        assert_eq!(path_issue("assets/sources/notes.markdown"), None);
        assert!(path_issue("assets/sources/notes.txt").is_some());
    }

    #[test]
    fn manifest_round_trip_keeps_optional_keys_out() {
        let m = serde_json::json!({
            "format": "tramme-project/1", "id": "abc-123", "name": "Test",
            "created": "2026-01-01T00:00:00.000Z", "modified": "2026-01-01T00:00:00.000Z",
        });
        let parsed = parse_manifest(m.to_string().as_bytes()).unwrap();
        assert_eq!(parsed.thumbnail, None);
        let back = manifest_json(&parsed);
        assert!(back.contains("\"format\": \"tramme-project/1\""));
        assert!(!back.contains("thumbnail"));
        assert!(parse_manifest(b"{}").is_err());
        assert!(parse_manifest(b"{\"format\":\"tramme-project/1\"}").is_err());
    }
}
