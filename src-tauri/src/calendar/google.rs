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
struct GoogleCalendar { id: String, #[serde(default)] primary: bool, #[serde(default)] summary: String, summary_override: Option<String>, background_color: Option<String>, access_role: Option<String>, time_zone: Option<String> }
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
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorSnapshot { primary_calendar: Option<String>, entries: Vec<EditorEntry> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EditorEntry { calendar_hash: String, event_hash: String, calendar_id: String, event: EditableEvent }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleCalendarData { #[serde(flatten)] data: CalendarData, editor: Option<EditorSnapshot> }

async fn fetch(id: &str, name: &str, color: &str) -> Result<(Vec<CalendarInfo>,Vec<Event>,EditorSnapshot),String> {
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
    let mut editor = EditorSnapshot { primary_calendar: None, entries: Vec::new() };
    let mut editor_bytes = 0usize;
    for cal in all {
        if cal.access_role.as_deref() == Some("freeBusyReader") { continue; }
        let cid = format!("g-{}", hash([id, cal.id.as_str()]));
        let can_write = matches!(cal.access_role.as_deref(), Some("owner" | "writer"));
        if can_write && cal.primary { editor.primary_calendar = Some(cal.id.clone()); }
        let title = cal.summary_override.as_deref().filter(|s| !s.is_empty()).unwrap_or(&cal.summary);
        calendars.push(CalendarInfo { id:cid.clone(), source:format!("google:{id}"), name:format!("{} · {}", short(name,254), short(title,200)), color:super::ics::hex_color(color).or_else(|| cal.background_color.as_deref().and_then(super::ics::hex_color)).unwrap_or_else(|| "#419cff".into()) });
        let mut token: Option<String> = None;
        for _ in 0..20 {
            let mut url = base()?;
            url.path_segments_mut().map_err(|_| "failed")?.pop_if_empty().push("calendars").push(&cal.id).push("events");
            url.query_pairs_mut().append_pair("timeMin", &from.to_string()).append_pair("timeMax", &to.to_string()).append_pair("singleEvents", "true").append_pair("showDeleted", "false").append_pair("maxResults", "250");
            if let Some(t) = &token { url.query_pairs_mut().append_pair("pageToken",t); }
            let list = page::<serde_json::Value>(&client,&access,url).await?;
            for raw in list.items {
                let parsed: GoogleEvent = serde_json::from_value(raw.clone()).map_err(|_| "parse")?;
                if let Some(agenda_event) = event(parsed,&cid,&zone) {
                    // Keep exact editable fields, never truncated text, in a bounded in-memory snapshot.
                    if can_write && editor_bytes < 4 * 1024 * 1024 {
                        if let Ok(detail) = serde_json::from_value::<EditableEvent>(raw) {
                            if editable(&detail, &detail.etag).is_ok() {
                                let entry = EditorEntry { calendar_hash: cid.clone(), event_hash: agenda_event.id.clone(), calendar_id: cal.id.clone(), event: detail };
                                if let Ok(bytes) = serde_json::to_vec(&entry) {
                                    if editor_bytes + bytes.len() <= 4 * 1024 * 1024 {
                                        editor_bytes += bytes.len(); editor.entries.push(entry);
                                    }
                                }
                            }
                        }
                    }
                    events.push(agenda_event);
                }
            }
            if events.len() > MAX_EVENTS { return Err("too-large".into()); }
            token = list.next_page_token;
            if token.is_none() { break; }
        }
        if token.is_some() { return Err("too-large".into()); }
    }
    events.sort_by_key(|e| (e.start,e.end));
    Ok((calendars,events,editor))
}
#[tauri::command]
pub async fn google_calendar_fetch(id: String, name: String, color: String) -> Result<GoogleCalendarData,String> {
    let result = tokio::time::timeout(std::time::Duration::from_secs(90), fetch(&id,&name,&color)).await.unwrap_or_else(|_| Err("offline".into()));
    let now = crate::now_ms();
    let (calendars,events,error,fetched_at,editor) = match result { Ok((c,e,s)) => (c,e,None,Some(now),Some(s)), Err(e) => (vec![],vec![],Some(e),None,None) };
    Ok(GoogleCalendarData { data: CalendarData { calendars, events, sources:vec![SourceStatus{id:format!("google:{id}"),error,fetched_at}], fetched_at:now }, editor })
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

// Event management backend. No automatic mutations; the next UI calls these only
// on explicit user actions. Keep provider IDs and ETags separate from agenda hashes.
use serde::Serialize;
use crate::google_accounts::calendar_write_access;
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WritableCalendar { id: String, name: String, primary: bool }
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EventDraft { summary: String, description: String, location: String, start: String, end: String, all_day: bool, recurrence: Option<RepeatDraft>, reminders: Option<ReminderDraft> }
#[derive(Deserialize, Serialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct RepeatDraft { frequency: String, interval: u16, count: Option<u16>, until: Option<String>, time_zone: String }
#[derive(Deserialize, Serialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct ReminderDraft { use_default: bool, overrides: Vec<Reminder> }
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Reminder { method: String, minutes: u16 }
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditableEvent { id: String, etag: String, #[serde(default)] summary: String, #[serde(default)] description: String, #[serde(default)] location: String, start: serde_json::Value, end: serde_json::Value, #[serde(default)] event_type: String, recurring_event_id: Option<String>, recurrence: Option<Vec<String>>, #[serde(default)] locked: bool, #[serde(default)] reminders: Option<serde_json::Value> }
fn safe_id(value: &str) -> Result<(),String> {
    if value.is_empty() || value.len()>1024 || value == "." || value == ".." || value.chars().any(char::is_control) { return Err("google-calendar-invalid-id".into()); } Ok(())
}
fn event_url(calendar: &str, event: Option<&str>) -> Result<Url,String> {
    safe_id(calendar)?; if let Some(e)=event {safe_id(e)?;}
    let mut url=base()?;
    { let mut segments=url.path_segments_mut().map_err(|_| "failed")?; segments.pop_if_empty().push("calendars").push(calendar).push("events"); if let Some(e)=event {segments.push(e);} }
    Ok(url)
}
fn draft_body(d: &EventDraft) -> Result<serde_json::Value,String> {
    if d.summary.trim().is_empty() || d.summary.len()>1000 || d.description.len()>16000 || d.location.len()>1000 { return Err("google-calendar-invalid-event".into()); }
    let (key, ordered)=if d.all_day { ("date", match (d.start.parse::<Date>(),d.end.parse::<Date>()) {(Ok(a),Ok(b))=>a<b,_=>false}) } else { ("dateTime",match (d.start.parse::<Timestamp>(),d.end.parse::<Timestamp>()) {(Ok(a),Ok(b))=>a<b,_=>false}) };
    if !ordered { return Err("google-calendar-invalid-event".into()); }
    let mut start=serde_json::Map::new(); start.insert(key.into(),serde_json::json!(d.start));
    let mut end=serde_json::Map::new(); end.insert(key.into(),serde_json::json!(d.end));
    let mut body=serde_json::json!({"summary":d.summary,"description":d.description,"location":d.location,"start":start,"end":end});
    if let Some(r)=&d.recurrence {
        if !matches!(r.frequency.as_str(),"DAILY"|"WEEKLY"|"MONTHLY"|"YEARLY") || !(1..=99).contains(&r.interval) || r.count.is_some_and(|n| !(1..=999).contains(&n)) || (r.count.is_some() && r.until.is_some()) { return Err("google-calendar-invalid-recurrence".into()); }
        let mut rule=format!("RRULE:FREQ={};INTERVAL={}",r.frequency,r.interval);
        if let Some(n)=r.count { rule.push_str(&format!(";COUNT={n}")); }
        if let Some(until)=&r.until {
            let date=until.parse::<Date>().map_err(|_| "google-calendar-invalid-recurrence")?;
            if until.len()!=10 {return Err("google-calendar-invalid-recurrence".into());}
            let compact=until.replace('-',"");
            if d.all_day { if date < d.start.parse::<Date>().map_err(|_| "google-calendar-invalid-recurrence")? {return Err("google-calendar-invalid-recurrence".into());} rule.push_str(&format!(";UNTIL={compact}")); }
            else {
                let zone=TimeZone::get(&r.time_zone).map_err(|_| "google-calendar-invalid-recurrence")?;
                let end_of_day=zone.to_ambiguous_timestamp(date.to_datetime("23:59:59".parse::<Time>().map_err(|_| "google-calendar-invalid-recurrence")?)).compatible().map_err(|_| "google-calendar-invalid-recurrence")?;
                if end_of_day < d.start.parse::<Timestamp>().map_err(|_| "google-calendar-invalid-recurrence")? {return Err("google-calendar-invalid-recurrence".into());}
                let utc=end_of_day.to_string();
                if utc.len()!=20 || !utc.ends_with('Z') {return Err("google-calendar-invalid-recurrence".into());}
                rule.push_str(&format!(";UNTIL={}",utc.replace('-',"").replace(':',"")));
            }
        }
        if !d.all_day { TimeZone::get(&r.time_zone).map_err(|_| "google-calendar-invalid-recurrence")?; body["start"]["timeZone"]=serde_json::json!(r.time_zone); body["end"]["timeZone"]=serde_json::json!(r.time_zone); }
        body["recurrence"]=serde_json::json!([rule]);
    }
    if let Some(r)=&d.reminders {
        if r.overrides.len()>5 || (r.use_default && !r.overrides.is_empty()) || r.overrides.iter().any(|x| !matches!(x.method.as_str(),"email"|"popup") || x.minutes>40320) {return Err("google-calendar-invalid-reminders".into());}
        body["reminders"]=serde_json::json!({"useDefault":r.use_default,"overrides":r.overrides});
        if r.use_default {body["reminders"].as_object_mut().unwrap().remove("overrides");}
    }
    Ok(body)
}
fn status(response: &reqwest::Response) -> Result<(),String> {
    match response.status().as_u16() { 200..=299=>Ok(()),401|403=>Err("auth".into()),404|410=>Err("not-found".into()),409|412=>Err("google-calendar-conflict".into()),429=>Err("google-calendar-rate-limit".into()),_=>Err("failed".into()) }
}
async fn decode<T: serde::de::DeserializeOwned>(response:reqwest::Response)->Result<T,String> { status(&response)?; let text=read_capped(response,2*1024*1024).await?; serde_json::from_str(&text).map_err(|_| "parse".into()) }
async fn writable(client:&Client,access:&str,calendar:&str)->Result<(),String> {
    safe_id(calendar)?; let mut url=base()?; url.path_segments_mut().map_err(|_| "failed")?.pop_if_empty().push("users").push("me").push("calendarList").push(calendar);
    let cal:GoogleCalendar=decode(client.get(url).bearer_auth(access).send().await.map_err(|_| "offline")?).await?;
    if !matches!(cal.access_role.as_deref(),Some("owner"|"writer")) {return Err("google-calendar-read-only".into());} Ok(())
}
async fn get_event(client:&Client,access:&str,calendar:&str,event:&str)->Result<EditableEvent,String> { decode(client.get(event_url(calendar,Some(event))?).bearer_auth(access).send().await.map_err(|_| "offline")?).await }
fn editable(event:&EditableEvent,etag:&str)->Result<(),String> {
    if etag.is_empty() || etag.len()>512 || event.etag!=etag {return Err("google-calendar-conflict".into());}
    if (!event.event_type.is_empty() && event.event_type!="default") || event.locked {return Err("google-calendar-special-event".into());} Ok(())
}
#[tauri::command]
pub async fn google_calendar_writable_list(id:String)->Result<Vec<WritableCalendar>,String> {
    let _guard=Guard::enter()?; let (client,access)=calendar_write_access(&id).await?; let mut result=Vec::new(); let mut next:Option<String>=None;
    for _ in 0..10 { let mut url=base()?.join("users/me/calendarList").map_err(|_| "failed")?; url.query_pairs_mut().append_pair("minAccessRole","writer").append_pair("maxResults","100"); if let Some(t)=&next {url.query_pairs_mut().append_pair("pageToken",t);}
      let p=page::<GoogleCalendar>(&client,&access,url).await?; for c in p.items {if matches!(c.access_role.as_deref(),Some("owner"|"writer")){result.push(WritableCalendar{id:c.id,name:c.summary_override.unwrap_or(c.summary),primary:c.primary});}} next=p.next_page_token; if next.is_none(){return Ok(result);} }
    Err("too-large".into())
}
#[tauri::command]
pub async fn google_calendar_event_get(id:String,calendar_id:String,event_id:String)->Result<EditableEvent,String> { let _guard=Guard::enter()?; let (c,a)=calendar_write_access(&id).await?; writable(&c,&a,&calendar_id).await?; get_event(&c,&a,&calendar_id,&event_id).await }
#[tauri::command]
pub async fn google_calendar_event_create(id:String,calendar_id:String,draft:EventDraft)->Result<EditableEvent,String> { let body=draft_body(&draft)?; let _guard=Guard::enter()?; let (c,a)=calendar_write_access(&id).await?; writable(&c,&a,&calendar_id).await?; let mut url=event_url(&calendar_id,None)?; url.query_pairs_mut().append_pair("sendUpdates","all"); decode(c.post(url).bearer_auth(a).json(&body).send().await.map_err(|_| "offline")?).await }
#[tauri::command]
pub async fn google_calendar_event_update(id:String,calendar_id:String,event_id:String,etag:String,draft:EventDraft)->Result<EditableEvent,String> { if draft.recurrence.is_some() {return Err("google-calendar-recurrence-edit-not-supported".into());} let mut body=draft_body(&draft)?; let _guard=Guard::enter()?; let (c,a)=calendar_write_access(&id).await?; writable(&c,&a,&calendar_id).await?; let before=get_event(&c,&a,&calendar_id,&event_id).await?; editable(&before,&etag)?; if before.recurrence.as_ref().is_some_and(|r| !r.is_empty()) { let obj=body.as_object_mut().unwrap(); obj.remove("start"); obj.remove("end"); } let mut url=event_url(&calendar_id,Some(&event_id))?; url.query_pairs_mut().append_pair("sendUpdates","all").append_pair("conferenceDataVersion","1").append_pair("supportsAttachments","true"); decode(c.patch(url).bearer_auth(a).header("If-Match",etag).json(&body).send().await.map_err(|_| "offline")?).await }
#[tauri::command]
pub async fn google_calendar_event_delete(id:String,calendar_id:String,event_id:String,etag:String,confirmed:bool)->Result<(),String> { if !confirmed {return Err("google-calendar-confirm-delete".into());} let _guard=Guard::enter()?; let (c,a)=calendar_write_access(&id).await?; writable(&c,&a,&calendar_id).await?; let before=get_event(&c,&a,&calendar_id,&event_id).await?; editable(&before,&etag)?; let mut url=event_url(&calendar_id,Some(&event_id))?; url.query_pairs_mut().append_pair("sendUpdates","all"); let response=c.delete(url).bearer_auth(a).header("If-Match",etag).send().await.map_err(|_| "offline")?; status(&response) }
#[cfg(test)]
mod write_tests {
    use super::*;
    #[test] fn draft_checks_order_and_exclusive_all_day_end(){ let mut d=EventDraft{summary:"Test".into(),description:String::new(),location:String::new(),start:"2026-12-30".into(),end:"2026-12-31".into(),all_day:true,recurrence:None,reminders:None}; assert_eq!(draft_body(&d).unwrap()["start"]["date"],"2026-12-30"); d.end=d.start.clone(); assert!(draft_body(&d).is_err()); }
    #[test] fn recurrence_and_reminders_validate() {
        let mut d=EventDraft{summary:"Test".into(),description:String::new(),location:String::new(),start:"2026-12-30".into(),end:"2026-12-31".into(),all_day:true,recurrence:Some(RepeatDraft{frequency:"WEEKLY".into(),interval:2,count:Some(3),until:None,time_zone:"UTC".into()}),reminders:Some(ReminderDraft{use_default:false,overrides:vec![Reminder{method:"popup".into(),minutes:10}]})};
        let b=draft_body(&d).unwrap(); assert_eq!(b["recurrence"][0],"RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3"); assert_eq!(b["reminders"]["overrides"][0]["minutes"],10);
        d.recurrence.as_mut().unwrap().interval=0; assert!(draft_body(&d).is_err()); d.recurrence=None; d.reminders.as_mut().unwrap().overrides[0].minutes=40321; assert!(draft_body(&d).is_err());
    }
    #[test] fn write_paths_are_encoded(){ assert!(event_url("a/b",Some("x/y")).unwrap().path().contains("a%2Fb/events/x%2Fy")); assert!(event_url("..",None).is_err()); }
}

// List editable single events and expanded recurring occurrences in the same time window as the agenda. Provider IDs stay separate from display hashes.
#[tauri::command]
pub async fn google_calendar_editable_list(id: String, calendar_id: String) -> Result<Vec<EditableEvent>, String> {
    let _guard = Guard::enter()?;
    let (client, access) = calendar_write_access(&id).await?;
    writable(&client, &access, &calendar_id).await?;
    let (from, to) = window(&TimeZone::system());
    let mut result = Vec::new();
    let mut next: Option<String> = None;
    for _ in 0..20 {
        let mut url = event_url(&calendar_id, None)?;
        url.query_pairs_mut().append_pair("timeMin", &from.to_string()).append_pair("timeMax", &to.to_string())
            .append_pair("singleEvents", "true").append_pair("showDeleted", "false").append_pair("orderBy", "startTime").append_pair("maxResults", "250");
        if let Some(token) = &next { url.query_pairs_mut().append_pair("pageToken", token); }
        let page = page::<EditableEvent>(&client, &access, url).await?;
        result.extend(page.items.into_iter().filter(|e| editable(e, &e.etag).is_ok()));
        if result.len() > MAX_EVENTS { return Err("too-large".into()); }
        next = page.next_page_token;
        if next.is_none() { return Ok(result); }
    }
    Err("too-large".into())
}


// Availability returns only time ranges, never event titles or credentials.
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct BusyEvent { id:String, start:Option<Moment>, end:Option<Moment>, status:Option<String>, transparency:Option<String> }
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct Availability { busy:Vec<(i64,i64)>, incomplete:bool }
async fn availability(id:&str, start:&str,end:&str,exclude_calendar:Option<&str>,exclude_event:Option<&str>)->Result<Availability,String>{
    let from=start.parse::<Timestamp>().map_err(|_| "google-calendar-invalid-event")?;
    let to=end.parse::<Timestamp>().map_err(|_| "google-calendar-invalid-event")?;
    let lo=from.as_millisecond(); let hi=to.as_millisecond();
    if hi<=lo || hi-lo>8*86400000 {return Err("google-calendar-invalid-range".into());}
    let _guard=Guard::enter()?; let (client,access)=calendar_access(id).await?;
    let mut result=Availability{busy:Vec::new(),incomplete:false};
    let mut next:Option<String>=None; let mut calendars=Vec::new();
    for _ in 0..10 {
        let mut url=base()?.join("users/me/calendarList").map_err(|_| "failed")?;
        url.query_pairs_mut().append_pair("maxResults","100").append_pair("showHidden","true");
        if let Some(t)=&next {url.query_pairs_mut().append_pair("pageToken",t);}
        let p=page::<GoogleCalendar>(&client,&access,url).await?; calendars.extend(p.items); next=p.next_page_token;
        if next.is_none() || calendars.len()>MAX_CALENDARS {break;}
    }
    if next.is_some() || calendars.len()>MAX_CALENDARS {result.incomplete=true;}
    if calendars.is_empty(){result.incomplete=true;}
    for cal in calendars.into_iter().take(MAX_CALENDARS){
        if !matches!(cal.access_role.as_deref(),Some("owner"|"writer"|"reader")){result.incomplete=true;continue;}
        let zone=match cal.time_zone.as_deref().and_then(|z|TimeZone::get(z).ok()){Some(z)=>z,None=>{result.incomplete=true;TimeZone::system()}};
        let mut token:Option<String>=None;
        for _ in 0..20 {
            let mut url=event_url(&cal.id,None)?;
            url.query_pairs_mut().append_pair("timeMin",start).append_pair("timeMax",end).append_pair("singleEvents","true").append_pair("showDeleted","false").append_pair("maxResults","250").append_pair("fields","nextPageToken,items(id,start,end,status,transparency)");
            if let Some(t)=&token{url.query_pairs_mut().append_pair("pageToken",t);}
            let p=match page::<BusyEvent>(&client,&access,url).await{Ok(p)=>p,Err(_)=>{result.incomplete=true;break;}};
            for e in p.items {
                if e.status.as_deref()==Some("cancelled") || e.transparency.as_deref()==Some("transparent") || (exclude_calendar==Some(cal.id.as_str()) && exclude_event==Some(e.id.as_str())){continue;}
                let times=e.start.as_ref().and_then(|s|event_time(s,&zone)).zip(e.end.as_ref().and_then(|s|event_time(s,&zone)));
                if let Some(((a,_),(b,_)))=times {if a<b && a<hi && b>lo {result.busy.push((a.max(lo),b.min(hi)));}} else {result.incomplete=true;}
                if result.busy.len()>MAX_EVENTS {return Err("too-large".into());}
            }
            token=p.next_page_token; if token.is_none(){break;}
        }
        if token.is_some(){result.incomplete=true;}
    }
    result.busy.sort_unstable(); Ok(result)
}
#[tauri::command]
pub async fn google_calendar_availability(id:String,start:String,end:String,exclude_calendar:Option<String>,exclude_event:Option<String>)->Result<Availability,String>{
    tokio::time::timeout(std::time::Duration::from_secs(90),availability(&id,&start,&end,exclude_calendar.as_deref(),exclude_event.as_deref())).await.map_err(|_| "offline".to_string())?
}
