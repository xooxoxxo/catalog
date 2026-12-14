use crate::item::Item;
use crate::{report::Report, services};
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct VulnInfo {
    pub id: String,
    pub aliases: Vec<String>,
    pub summary: String,
    pub severity: String, // MALWARE | CRITICAL | HIGH | MODERATE | LOW | UNKNOWN
    pub fixed: Option<String>,
    pub url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SecurityFinding {
    pub item_id: String,
    pub package: String,
    pub version: String,
    pub ecosystem: String,
    pub vulns: Vec<VulnInfo>,
}

/// Map a catalog source to its OSV ecosystem (None = not scannable by OSV).
pub fn osv_ecosystem(source: &str) -> Option<&'static str> {
    match source {
        "npm" | "bun" => Some("npm"),
        "cargo" => Some("crates.io"),
        "pipx" | "uv" => Some("PyPI"),
        _ => None,
    }
}

/// (ecosystem, name, version) for a queryable item; None if no ecosystem or no version.
pub fn query_for(item: &Item) -> Option<(String, String, String)> {
    let eco = osv_ecosystem(&item.source)?;
    let v = item.version.as_deref().filter(|s| !s.is_empty())?;
    Some((eco.to_string(), item.name.clone(), v.to_string()))
}

// ---- /v1/querybatch response ----
#[derive(serde::Deserialize)]
struct BatchResp {
    results: Vec<BatchResult>,
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct BatchResult {
    #[serde(default)]
    vulns: Vec<BatchVuln>,
}
#[derive(serde::Deserialize)]
struct BatchVuln {
    id: String,
}

/// Per-query vuln-id lists, parallel to the queries array.
fn parse_querybatch(json: &str, expected: usize) -> Result<Vec<Vec<String>>, String> {
    let batch: BatchResp = serde_json::from_str(json).map_err(|_| "Malformed OSV response")?;
    if batch.results.len() != expected {
        return Err("Incomplete OSV response".into());
    }
    batch
        .results
        .into_iter()
        .map(|r| {
            r.vulns
                .into_iter()
                .map(|v| {
                    if v.id.is_empty() {
                        Err("Missing advisory ID".into())
                    } else {
                        Ok(v.id)
                    }
                })
                .collect()
        })
        .collect()
}

// ---- /v1/vulns/{id} response ----
#[derive(serde::Deserialize)]
struct VulnResp {
    id: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    details: String,
    #[serde(default)]
    aliases: Vec<String>,
    #[serde(default)]
    database_specific: DbSpecific,
}
#[derive(serde::Deserialize, Default)]
struct DbSpecific {
    #[serde(default)]
    severity: Option<String>,
}
pub fn severity_of(id: &str, db_sev: Option<&str>) -> String {
    if id.starts_with("MAL-") {
        return "MALWARE".to_string();
    }
    match db_sev.map(|s| s.to_uppercase()).as_deref() {
        Some("CRITICAL") => "CRITICAL",
        Some("HIGH") => "HIGH",
        Some("MODERATE") | Some("MEDIUM") => "MODERATE",
        Some("LOW") => "LOW",
        _ => "UNKNOWN",
    }
    .to_string()
}

pub fn parse_vuln(json: &str) -> Option<VulnInfo> {
    let v: VulnResp = serde_json::from_str(json).ok()?;
    let summary = if !v.summary.is_empty() {
        v.summary.clone()
    } else if !v.details.is_empty() {
        v.details.chars().take(140).collect()
    } else {
        String::new()
    };
    // A detail record may cover many packages and ranges. Avoid unverified fix advice.
    let fixed = None;
    let severity = severity_of(&v.id, v.database_specific.severity.as_deref());
    let url = format!("https://osv.dev/vulnerability/{}", v.id);
    Some(VulnInfo {
        id: v.id,
        aliases: v.aliases,
        summary,
        severity,
        fixed,
        url,
    })
}

fn check<F: Fn(usize, usize)>(
    items: &[Item],
    progress: F,
    post: impl FnOnce(String) -> Result<String, String>,
    detail: impl Fn(&str) -> Option<VulnInfo>,
) -> Report<SecurityFinding> {
    let q: Vec<_> = items
        .iter()
        .filter_map(|it| query_for(it).map(|id| (it, id)))
        .collect();
    let mut report = Report::new(items.len());
    report.skipped = items.len() - q.len();
    if q.is_empty() {
        return report;
    }
    let queries:Vec<_>=q.iter().map(|(_, (eco,name,version))|serde_json::json!({"package":{"ecosystem":eco,"name":name},"version":version})).collect();
    let ids = match post(serde_json::json!({"queries":queries}).to_string())
        .and_then(|s| parse_querybatch(&s, q.len()))
    {
        Ok(ids) => ids,
        Err(e) => {
            report.errors.push(e);
            return report;
        }
    };
    report.checked = q.len();
    for (i, ((it, (ecosystem, package, version)), ids)) in q.into_iter().zip(ids).enumerate() {
        if !ids.is_empty() {
            let vulns = ids
                .into_iter()
                .map(|id| {
                    detail(&id).filter(|v| v.id == id).unwrap_or_else(|| {
                        report.errors.push(format!("Missing details for {id}"));
                        VulnInfo {
                            url: format!("https://osv.dev/vulnerability/{id}"),
                            id,
                            severity: "UNKNOWN".into(),
                            summary: "Advisory details unavailable".into(),
                            aliases: vec![],
                            fixed: None,
                        }
                    })
                })
                .collect();
            report.rows.push(SecurityFinding {
                item_id: it.id.clone(),
                package,
                version,
                ecosystem,
                vulns,
            });
        }
        progress(i + 1, report.checked);
    }
    report
}
pub fn scan(
    items: &[Item],
    cancelled: &std::sync::atomic::AtomicBool,
    progress: impl Fn(usize, usize),
) -> Result<Report<SecurityFinding>, String> {
    let client = services::client()?;
    Ok(check(
        items,
        progress,
        |body| {
            services::text(
                client
                    .post("https://api.osv.dev/v1/querybatch")
                    .header("Content-Type", "application/json")
                    .body(body),
            )
        },
        |id| {
            if cancelled.load(std::sync::atomic::Ordering::Acquire) {
                return None;
            }
            services::text(client.get(format!("https://api.osv.dev/v1/vulns/{id}")))
                .ok()
                .and_then(|s| parse_vuln(&s))
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::item::Item;

    fn item(source: &str, name: &str, version: Option<&str>) -> Item {
        Item {
            id: format!("{source}:{name}"),
            name: name.into(),
            source: source.into(),
            source_detail: None,
            version: version.map(String::from),
            exec_path: None,
            homepage: None,
            raw_desc: None,
            installed_on_request: None,
        }
    }

    #[test]
    fn rejects_errors_and_truncated_batches() {
        assert!(parse_querybatch(r#"{"results":[{"error":"unavailable"}]}"#, 1).is_err());
        assert!(parse_querybatch(r#"{"results":[{"next_page_token":"next"}]}"#, 1).is_err());
    }
    #[test]
    fn ecosystem_map() {
        assert_eq!(osv_ecosystem("npm"), Some("npm"));
        assert_eq!(osv_ecosystem("bun"), Some("npm"));
        assert_eq!(osv_ecosystem("cargo"), Some("crates.io"));
        assert_eq!(osv_ecosystem("pipx"), Some("PyPI"));
        assert_eq!(osv_ecosystem("uv"), Some("PyPI"));
        assert_eq!(osv_ecosystem("go"), None);
        assert_eq!(osv_ecosystem("brew"), None);
    }

    #[test]
    fn query_for_requires_ecosystem_and_version() {
        assert_eq!(
            query_for(&item("npm", "lodash", Some("4.17.4"))),
            Some(("npm".into(), "lodash".into(), "4.17.4".into()))
        );
        assert_eq!(query_for(&item("npm", "x", None)), None);
        assert_eq!(query_for(&item("npm", "x", Some(""))), None);
        assert_eq!(query_for(&item("brew", "ripgrep", Some("14.1"))), None);
    }

    #[test]
    fn querybatch_parses_parallel_results() {
        let json = r#"{"results":[{"vulns":[{"id":"GHSA-1"},{"id":"CVE-2"}]},{},{"vulns":[{"id":"MAL-3"}]}]}"#;
        assert_eq!(
            parse_querybatch(json, 3).unwrap(),
            vec![
                vec!["GHSA-1".to_string(), "CVE-2".to_string()],
                vec![] as Vec<String>,
                vec!["MAL-3".to_string()]
            ]
        );
        assert!(parse_querybatch("garbage", 1).is_err());
        assert!(parse_querybatch(json, 4).is_err());
    }

    #[test]
    fn severity_buckets() {
        assert_eq!(severity_of("MAL-2024-1", None), "MALWARE");
        assert_eq!(severity_of("GHSA-x", Some("HIGH")), "HIGH");
        assert_eq!(severity_of("GHSA-x", Some("medium")), "MODERATE");
        assert_eq!(severity_of("GHSA-x", Some("critical")), "CRITICAL");
        assert_eq!(severity_of("GHSA-x", None), "UNKNOWN");
    }

    #[test]
    fn vuln_detail_extracts_fields() {
        let json = r#"{"id":"GHSA-jf85","summary":"Prototype pollution",
          "aliases":["CVE-2021-23337"],
          "affected":[{"ranges":[{"events":[{"introduced":"0"},{"fixed":"4.17.21"}]}]}],
          "database_specific":{"severity":"HIGH"}}"#;
        let v = parse_vuln(json).unwrap();
        assert_eq!(v.id, "GHSA-jf85");
        assert_eq!(v.aliases, vec!["CVE-2021-23337"]);
        assert_eq!(v.summary, "Prototype pollution");
        assert_eq!(v.severity, "HIGH");
        assert_eq!(v.fixed, None);
        assert_eq!(v.url, "https://osv.dev/vulnerability/GHSA-jf85");
    }

    #[test]
    fn vuln_detail_falls_back_to_details_and_no_fix() {
        let json = r#"{"id":"MAL-1","details":"this package is malicious","affected":[]}"#;
        let v = parse_vuln(json).unwrap();
        assert_eq!(v.severity, "MALWARE");
        assert_eq!(v.summary, "this package is malicious");
        assert_eq!(v.fixed, None);
    }

    #[test]
    fn coverage_requires_responses_and_keeps_unresolved_ids() {
        let data = [item("npm", "x", Some("1")), item("go", "y", None)];
        let run = |s: Result<String, String>| check(&data, |_, _| {}, |_| s, |_| None);
        let failed = run(Err("offline".into()));
        assert_eq!(failed.checked, 0);
        assert!(!failed.errors.is_empty());
        let ok = run(Ok(r#"{"results":[{}]}"#.into()));
        assert!(ok.errors.is_empty());
        assert_eq!(ok.checked, 1);
        assert_eq!(ok.skipped, 1);
        let partial = run(Ok(r#"{"results":[{"vulns":[{"id":"GHSA-1"}]}]}"#.into()));
        assert_eq!(partial.rows[0].vulns[0].id, "GHSA-1");
        assert!(!partial.errors.is_empty());
        let zero = check(&data[1..], |_, _| {}, |_| panic!(), |_| None);
        assert_eq!(zero.skipped, 1);
        assert_eq!(zero.checked, 0);
    }
}
