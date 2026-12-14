use crate::item::Item;
use crate::security::{severity_of, SecurityFinding, VulnInfo};
use crate::{report::Report, services};

/// brew/cask only: normalized NVD product guess (name minus @suffix, lowercased).
pub fn nvd_product(item: &Item) -> Option<String> {
    if item.source != "brew" && item.source != "cask" {
        return None;
    }
    let base = item
        .name
        .split('@')
        .next()
        .unwrap_or(&item.name)
        .trim()
        .to_lowercase()
        .replace(' ', "_");
    if base.is_empty() {
        None
    } else {
        Some(base)
    }
}

/// Version-aware partial CPE; vendor wildcarded so NVD matches by product+version.
pub fn build_match_string(product: &str, version: &str) -> String {
    format!("cpe:2.3:a:*:{product}:{version}:*:*:*:*:*:*:*")
}

// ---- NVD CVE API 2.0 response ----
#[derive(serde::Deserialize)]
struct NvdResp {
    #[serde(rename = "totalResults")]
    total: usize,
    #[serde(rename = "startIndex")]
    start: usize,
    vulnerabilities: Vec<NvdItem>,
}
#[derive(serde::Deserialize)]
struct NvdItem {
    cve: NvdCve,
}
#[derive(serde::Deserialize)]
struct NvdCve {
    id: String,
    #[serde(default)]
    descriptions: Vec<NvdDesc>,
    #[serde(default)]
    metrics: NvdMetrics,
}
#[derive(serde::Deserialize)]
struct NvdDesc {
    lang: String,
    value: String,
}
#[derive(serde::Deserialize, Default)]
struct NvdMetrics {
    #[serde(default, rename = "cvssMetricV31")]
    v31: Vec<NvdMetric>,
    #[serde(default, rename = "cvssMetricV30")]
    v30: Vec<NvdMetric>,
}
#[derive(serde::Deserialize)]
struct NvdMetric {
    #[serde(rename = "cvssData")]
    data: NvdCvss,
}
#[derive(serde::Deserialize)]
struct NvdCvss {
    #[serde(rename = "baseSeverity", default)]
    base_severity: Option<String>,
}

pub fn parse_nvd_cves(json: &str) -> Result<Vec<VulnInfo>, String> {
    let r: NvdResp = serde_json::from_str(json).map_err(|_| "Invalid NVD response")?;
    if r.start != 0
        || r.total != r.vulnerabilities.len()
        || r.vulnerabilities.iter().any(|v| v.cve.id.trim().is_empty())
    {
        return Err("Incomplete NVD response".into());
    }
    Ok(r.vulnerabilities
        .into_iter()
        .map(|it| {
            let cve = it.cve;
            let summary: String = cve
                .descriptions
                .iter()
                .find(|d| d.lang == "en")
                .map(|d| d.value.chars().take(140).collect())
                .unwrap_or_default();
            let sev = cve
                .metrics
                .v31
                .first()
                .or_else(|| cve.metrics.v30.first())
                .and_then(|m| m.data.base_severity.clone());
            let severity = severity_of(&cve.id, sev.as_deref());
            let url = format!("https://nvd.nist.gov/vuln/detail/{}", cve.id);
            VulnInfo {
                id: cve.id,
                aliases: vec![],
                summary,
                severity,
                fixed: None,
                url,
            }
        })
        .collect())
}
pub fn scan(
    items: &[Item],
    api_key: &str,
    cancelled: &std::sync::atomic::AtomicBool,
    progress: impl Fn(usize, usize),
) -> Result<Report<SecurityFinding>, String> {
    let client = services::client()?;
    let mut report = Report::new(items.len());
    let targets: Vec<_> = items
        .iter()
        .filter_map(|it| {
            Some((
                it,
                nvd_product(it)?,
                it.version.as_ref().filter(|v| !v.is_empty())?,
            ))
        })
        .collect();
    let total = targets.len();
    report.skipped = items.len() - total;
    for (i, (it, package, version)) in targets.into_iter().enumerate() {
        if i > 0 {
            std::thread::sleep(std::time::Duration::from_millis(700));
        }
        if cancelled.load(std::sync::atomic::Ordering::Acquire) {
            return Err("Cancelled".into());
        }
        let mut url =
            reqwest::Url::parse("https://services.nvd.nist.gov/rest/json/cves/2.0").unwrap();
        url.query_pairs_mut()
            .append_pair("virtualMatchString", &build_match_string(&package, version));
        match services::text(client.get(url).header("apiKey", api_key))
            .and_then(|s| parse_nvd_cves(&s))
        {
            Ok(vulns) => {
                report.checked += 1;
                if !vulns.is_empty() {
                    report.rows.push(SecurityFinding {
                        item_id: it.id.clone(),
                        package,
                        version: version.clone(),
                        ecosystem: "Homebrew (NVD)".into(),
                        vulns,
                    });
                }
            }
            Err(e) => {
                report.errors.push(format!("NVD stopped at {package}. {e}"));
                break;
            }
        }
        progress(i + 1, total);
    }
    Ok(report)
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
    fn product_only_brew_cask_normalized() {
        assert_eq!(
            nvd_product(&item("brew", "openssl@3", Some("3.2"))).as_deref(),
            Some("openssl")
        );
        assert_eq!(
            nvd_product(&item("cask", "google-chrome", Some("120"))).as_deref(),
            Some("google-chrome")
        );
        assert_eq!(nvd_product(&item("npm", "lodash", Some("4"))), None);
    }
    #[test]
    fn match_string_is_version_scoped() {
        assert_eq!(
            build_match_string("wget", "1.21"),
            "cpe:2.3:a:*:wget:1.21:*:*:*:*:*:*:*"
        );
    }
    #[test]
    fn parse_nvd_extracts_fields_and_skips_garbage() {
        let json = r#"{"totalResults":1,"startIndex":0,"vulnerabilities":[{"cve":{"id":"CVE-2023-1","descriptions":[{"lang":"es","value":"x"},{"lang":"en","value":"Buffer overflow in foo"}],"metrics":{"cvssMetricV31":[{"cvssData":{"baseSeverity":"HIGH"}}]}}}]}"#;
        let v = parse_nvd_cves(json).unwrap();
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].id, "CVE-2023-1");
        assert_eq!(v[0].summary, "Buffer overflow in foo");
        assert_eq!(v[0].severity, "HIGH");
        assert_eq!(v[0].url, "https://nvd.nist.gov/vuln/detail/CVE-2023-1");
        assert!(parse_nvd_cves("garbage").is_err());
        assert!(
            parse_nvd_cves(r#"{"totalResults":2,"startIndex":0,"vulnerabilities":[]}"#).is_err()
        );
        assert!(
            parse_nvd_cves(r#"{"totalResults":0,"startIndex":0,"vulnerabilities":[]}"#)
                .unwrap()
                .is_empty()
        );
    }
}
