//! Read-only Google Calendar adapter. Responses are never written to the legacy disk cache.
use super::{CalendarData, CalendarInfo, Event, SourceStatus, hash, read_capped, window, https_link};
use crate::google_accounts::{calendar_access, Guard};
use jiff::{Timestamp, civil::{Date, Time}, tz::TimeZone};
use serde::Deserialize;
use reqwest::{Client, Url};
const BASE: &str = "https://www.googleapis.com/calendar/v3/";
const MAX_CALENDARS: usize = 40;
const MAX_EVENTS: usize = 5000;
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", bound(deserialize = "T: Deserialize<'de>"))]
struct Page<T> { #[serde(default)] items: Vec<T>, next_page_token: Option<String> }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleCalendar { id: String, #[serde(default)] summary: String, summary_override: Option<String>, background_color: Option<String>, access_role: Option<String> }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Moment { date_time: Option<String>, date: Option<String> }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleEvent { id: String, #[serde(default)] summary: String, #[serde(default)] location: String, #[serde(default)] description: String, hangout_link: Option<String>, start: Option<Moment>, end: Option<Moment>, status: Option<String> }
fn event_time(moment: &Moment, zone: &TimeZone) -> Option<(i64,bool)> {
    if let Some(raw) = &moment.date_time { return raw.parse::<Timestamp>().ok().map(|t| (t.as_millisecond(), false)); }
    let date = moment.date.as_ref()?.parse::<Date>().ok()?;
    zone.to_ambiguous_timestamp(date.to_datetime(Time::midnight())).compatible().ok().map(|t| (t.as_millisecond(), true))
}
fn short(text: &str, n: usize) -> String { text.chars().take(n).collect() }
fn event(raw: GoogleEvent, calendar: &str, zone: &TimeZone) -> Option<Event> {
    if raw.status.as_deref() == Some("cancelled") { return None; }
    let (start, all_day) = event_time(raw.start.as_ref()?, zone)?;
    let (end, end_all_day) = event_time(raw.end.as_ref()?, zone)?;
    if end < start || all_day != end_all_day { return None; }
    Some(Event { id: format!("g-{}", hash([calendar, raw.id.as_str(), &start.to_string()])), calendar: calendar.into(), title: short(&raw.summary, 1000), location: short(&raw.location, 1000), url: raw.hangout_link.as_deref().and_then(https_link).map(|u| u.to_string()).unwrap_or_default(), description: short(&raw.description, 4000), start, end, all_day })
}
async fn page<T: serde::de::DeserializeOwned>(client: &Client, access: &str, url: Url) -> Result<Page<T>, String> {
    let response = client.get(url).bearer_auth(access).send().await.map_err(|_| "offline")?;
    match response.status().as_u16() { 200..=299 => {}, 401 | 403 => return Err("auth".into()), 404 | 410 => return Err("not-found".into()), _ => return Err("failed".into()) }
    let body = read_capped(response, 8 * 1024 * 1024).await?;
    serde_json::from_str(&body).map_err(|_| "parse".into())
}
fn base() -> Result<Url,String> { Url::parse(BASE).map_err(|_| "failed".into()) }
async fn fetch(id: &str, name: &str, color: &str) -> Result<(Vec<CalendarInfo>,Vec<Event>),String> {
    let _guard = Guard::enter()?;
    let (client, access) = calendar_access(id).await?;
    let zone = TimeZone::system();
    let (from,to) = window(&zone);
    let mut all = Vec::new();
    let mut next: Option<String> = None;
    for _ in 0..10 {
        let mut url = base()?.join("users/me/calendarList").map_err(|_| "failed")?;
        url.query_pairs_mut().append_pair("maxResults", "100").append_pair("minAccessRole", "reader");
        if let Some(token) = &next { url.query_pairs_mut().append_pair("pageToken", token); }
        let list = page::<GoogleCalendar>(&client,&access,url).await?;
        all.extend(list.items);
        if all.len() > MAX_CALENDARS { return Err("too-large".into()); }
        next = list.next_page_token;
        if next.is_none() { break; }
    }
    if next.is_some() { return Err("too-large".into()); }
    let mut calendars = Vec::new(); let mut events = Vec::new();
    for cal in all {
        if cal.access_role.as_deref() == Some("freeBusyReader") { continue; }
        let cid = format!("g-{}", hash([id, cal.id.as_str()]));
        let title = cal.summary_override.as_deref().filter(|s| !s.is_empty()).unwrap_or(&cal.summary);
        calendars.push(CalendarInfo { id:cid.clone(), source:format!("google:{id}"), name:format!("{} · {}", short(name,254), short(title,200)), color:super::ics::hex_color(color).or_else(|| cal.background_color.as_deref().and_then(super::ics::hex_color)).unwrap_or_else(|| "#419cff".into()) });
        let mut token: Option<String> = None;
        for _ in 0..20 {
            let mut url = base()?;
            url.path_segments_mut().map_err(|_| "failed")?.pop_if_empty().push("calendars").push(&cal.id).push("events");
            url.query_pairs_mut().append_pair("timeMin", &from.to_string()).append_pair("timeMax", &to.to_string()).append_pair("singleEvents", "true").append_pair("showDeleted", "false").append_pair("maxResults", "250");
            if let Some(t) = &token { url.query_pairs_mut().append_pair("pageToken",t); }
            let list = page::<GoogleEvent>(&client,&access,url).await?;
            events.extend(list.items.into_iter().filter_map(|e| event(e,&cid,&zone)));
            if events.len() > MAX_EVENTS { return Err("too-large".into()); }
            token = list.next_page_token;
            if token.is_none() { break; }
        }
        if token.is_some() { return Err("too-large".into()); }
    }
    events.sort_by_key(|e| (e.start,e.end));
    Ok((calendars,events))
}
#[tauri::command]
pub async fn google_calendar_fetch(id: String, name: String, color: String) -> Result<CalendarData,String> {
    let result = tokio::time::timeout(std::time::Duration::from_secs(90), fetch(&id,&name,&color)).await.unwrap_or_else(|_| Err("offline".into()));
    let now = crate::now_ms();
    let (calendars,events,error,fetched_at) = match result { Ok((c,e)) => (c,e,None,Some(now)), Err(e) => (vec![],vec![],Some(e),None) };
    Ok(CalendarData { calendars, events, sources:vec![SourceStatus{id:format!("google:{id}"),error,fetched_at}], fetched_at:now })
}
#[cfg(test)]
mod tests {
 use super::*;
 #[test] fn date_times_and_all_day_dates() {
    let z = TimeZone::UTC;
    assert_eq!(event_time(&Moment{date_time:Some("2026-12-30T10:00:00+01:00".into()),date:None}, &z), Some(("2026-12-30T09:00:00Z".parse::<Timestamp>().unwrap().as_millisecond(),false)));
    assert_eq!(event_time(&Moment{date_time:None,date:Some("2026-12-30".into())},&z),Some(("2026-12-30T00:00:00Z".parse::<Timestamp>().unwrap().as_millisecond(),true)));
 }
 #[test] fn calendar_id_is_a_single_encoded_path_segment() { let mut u=base().unwrap(); u.path_segments_mut().unwrap().pop_if_empty().push("calendars").push("a/b?x").push("events"); assert!(u.path().contains("a%2Fb%3Fx")); }
}
