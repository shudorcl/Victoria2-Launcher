use super::*;
use std::{collections::BTreeMap, ops::Range};
pub type Values = BTreeMap<String, String>;
type Spans = BTreeMap<String, Range<usize>>;
pub fn config(root: &Path) -> PathBuf {
    if !root.join(INI).exists() && root.join(LEGACY).is_file() {
        root.join(LEGACY)
    } else {
        root.join(INI)
    }
}
// Offsets refer to original bytes so comments and line endings need no transcoding.
pub fn parse(raw: &[u8]) -> Result<(Values, Spans)> {
    let mut values = Values::new();
    let mut spans = Spans::new();
    let mut start = if raw.starts_with(&[239, 187, 191]) {
        3
    } else {
        0
    };
    for line in raw[start..].split_inclusive(|&b| b == b'\n') {
        let offset = start;
        start += line.len();
        let body = line
            .split(|&b| b == b';' || b == b'#')
            .next()
            .unwrap()
            .trim_ascii();
        let Some(eq) = body.iter().position(|&b| b == b'=') else {
            continue;
        };
        let key = body[..eq].trim_ascii();
        if key.is_empty()
            || !key
                .iter()
                .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || *c == b'_')
        {
            continue;
        }
        let value = body[eq + 1..].trim_ascii();
        if !value.is_ascii() {
            continue;
        }
        let key = std::str::from_utf8(key)?.to_string();
        let from = offset + (value.as_ptr() as usize - line.as_ptr() as usize);
        if spans
            .insert(key.clone(), from..from + value.len())
            .is_some()
        {
            return Err(format!("Duplicate key: {key}").into());
        }
        values.insert(key, std::str::from_utf8(value)?.to_string());
    }
    Ok((values, spans))
}
pub fn patch(raw: &[u8], changes: &Values) -> Result<Vec<u8>> {
    let (mut values, spans) = parse(raw)?;
    let mut edits = vec![];
    for (key, v) in changes {
        let span = spans
            .get(key)
            .ok_or_else(|| format!("Unknown setting: {key}"))?;
        if v.len() > 4096
            || !v.bytes().all(|b| b.is_ascii_graphic() || b == b' ')
            || v.contains([';', '#', '='])
        {
            return Err(format!("Invalid value: {key}").into());
        }
        match key.as_str() {
            "COMBAT_ROLL_MIN"
            | "COMBAT_ROLL_MAX"
            | "FACTORY_LACK_ICON_DEBOUNCE_MS"
            | "STATE_SAVINGS_CAP_POUNDS"
            | "VASSAL_COLOR_PERCENT" => {
                let n = v.parse::<u32>()?;
                if n > i32::MAX as u32 || (key == "VASSAL_COLOR_PERCENT" && n > 100) {
                    return Err(format!("Invalid range: {key}").into());
                }
            }
            "SP_WINDOW_FROM"
            | "SP_WINDOW_TO"
            | "MONEY_WATCH_TAGS"
            | "FACTORY_COLONIAL_EXTRA_WHITELIST" => {}
            _ if matches!(values[key].as_str(), "1" | "0") && !matches!(v.as_str(), "1" | "0") => {
                return Err(format!("Expected 0/1: {key}").into())
            }
            _ => {}
        }
        values.insert(key.clone(), v.clone());
        edits.push((span, v));
    }
    let on = |k: &str| values.get(k).is_some_and(|v| v == "1");
    if on("TRADE_PRICE_DELTA_PERCENTUAL") && on("TRADE_PRICE_DELTA_EXPONENTIAL") {
        return Err("Conflicting trade rules / 价格规则互斥".into());
    }
    if on("COMBAT_ENABLE_ROLL_CHANGES") {
        let number = |k: &str| values.get(k).and_then(|v| v.parse::<i32>().ok());
        if number("COMBAT_ROLL_MIN") > number("COMBAT_ROLL_MAX") {
            return Err("Invalid roll range / 骰子范围无效".into());
        }
    }
    edits.sort_by_key(|(span, _)| std::cmp::Reverse(span.start));
    let mut out = raw.to_vec();
    for (span, v) in edits {
        out.splice(span.clone(), v.bytes());
    }
    Ok(out)
}
pub fn merge(old: &[u8], template: &[u8]) -> Result<Vec<u8>> {
    let existing = parse(old)?.0;
    if existing.is_empty() {
        return Err("Unrecognized INI / 无法识别现有配置".into());
    }
    let mut out = old.to_vec();
    let eol = if old.contains(&b'\r') { "\r\n" } else { "\n" };
    for (k, v) in parse(template)?.0 {
        if !existing.contains_key(&k) {
            out.extend_from_slice(format!("{eol}{k}={v}").as_bytes());
        }
    }
    Ok(out)
}
