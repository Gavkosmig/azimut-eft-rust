use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::OnceLock,
};

pub type Pt = [f64; 2];
fn num(x: &str) -> f64 {
    x.parse().unwrap()
}
fn xy(f: &[&str], i: usize) -> Pt {
    [num(f[i]), num(f[i + 1])]
}
fn dist(a: Pt, b: Pt) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}
fn lines(s: &'static str) -> impl Iterator<Item = Vec<&'static str>> {
    s.trim_start_matches('\u{feff}')
        .lines()
        .filter(|s| !s.starts_with('#') && !s.trim().is_empty())
        .map(|s| s.split('|').collect())
}
#[derive(Clone, Serialize, Debug)]
pub struct Fix {
    pub p: Pt,
    pub y: f64,
    pub h: Option<f64>,
    pub t: u64,
    pub file: String,
}
pub fn parse(name: &str, t: u64) -> Option<Fix> {
    static PAT: OnceLock<Regex> = OnceLock::new();
    let re=PAT.get_or_init(|| Regex::new(&r"(?i)^\d{4}-\d\d-\d\d(?:\[\d\d-\d\d(?:-\d\d)?\]|_\d\d-\d\d-\d\d)_?\s*#,\s*#,\s*#(?:_?\s*#,\s*#,\s*#,\s*#(?:_#)?)?_?\s*(?:\(\d+\))?\.png$".replace('#',r"([+-]?\d+(?:\.\d+)?)")).unwrap());
    let c = re.captures(name)?;
    let v = |i: usize| {
        c.get(i)?
            .as_str()
            .parse::<f64>()
            .ok()
            .filter(|v| v.is_finite() && v.abs() < 1e8)
    };
    let mut h = None;
    if c.get(7).is_some() {
        let (x, y, z, w) = (v(4)?, v(5)?, v(6)?, v(7)?);
        let (a, b) = (2. * (x * z + w * y), w * w + z * z - x * x - y * y);
        if a.hypot(b) > 0.0001 {
            h = Some(a.atan2(b))
        }
    }
    Some(Fix {
        p: [v(1)?, v(3)?],
        y: v(2)?,
        h,
        t,
        file: name.into(),
    })
}
#[derive(Serialize)]
pub struct Map {
    pub id: String,
    pub name: String,
    pub bounds: [f64; 4],
    pub rot: i32,
}
impl Map {
    pub fn pos(&self, [x, z]: Pt) -> Pt {
        let [l, t, r, b] = self.bounds;
        let (u, v) = ((x - l) / (r - l), (z - t) / (b - t));
        if self.rot == 90 {
            [1. - v, u]
        } else {
            [u, v]
        }
    }
}
#[derive(Serialize)]
struct Objective {
    id: String,
    kind: String,
    text: String,
    maps: Vec<String>,
    points: HashMap<String, Vec<Pt>>,
}
#[derive(Serialize)]
struct Quest {
    id: String,
    name: String,
    trader: String,
    level: String,
    xp: String,
    goals: Vec<Objective>,
}
#[derive(Serialize, Clone)]
pub struct Spot {
    pub p: Pt,
    pub name: String,
    kind: String,
    key: String,
    extra: String,
    groups: Vec<String>,
}
#[derive(Default, Serialize)]
pub struct Catalog {
    #[serde(skip)]
    grid: Option<crate::roads::Grid>,
    pub maps: Vec<Map>,
    quests: Vec<Quest>,
    spots: HashMap<String, Vec<Spot>>,
    floors: Vec<Vec<&'static str>>,
    zones: Vec<Vec<&'static str>>,
    #[serde(skip)]
    supplies: Vec<Vec<&'static str>>,
}
impl Catalog {
    pub fn load() -> Self {
        let mut d = Self::default();
        for f in lines(include_str!("../assets/maps/catalog.txt")) {
            d.spots.entry(f[0].into()).or_default();
            d.maps.push(Map {
                id: f[0].into(),
                name: f[6].into(),
                rot: f[1].parse().unwrap(),
                bounds: [num(f[2]), num(f[3]), num(f[4]), num(f[5])],
            });
        }
        d.maps.sort_by(|a, b| a.name.cmp(&b.name));
        for line in include_str!("../assets/quests.txt").lines() {
            let f: Vec<_> = line.split('\t').collect();
            match f[0] {
                "Q" => d.quests.push(Quest {
                    id: f[1].into(),
                    name: f[2].into(),
                    trader: f[3].into(),
                    level: f[4].into(),
                    xp: f[5].into(),
                    goals: vec![],
                }),
                "O" => {
                    let q = d.quests.last_mut().unwrap();
                    q.goals.push(Objective {
                        id: format!("{}:{}", q.id, q.goals.len()),
                        kind: f[1].into(),
                        text: f[2].into(),
                        maps: f[3]
                            .split(',')
                            .filter(|m| !m.is_empty())
                            .map(String::from)
                            .collect(),
                        points: HashMap::new(),
                    })
                }
                "P" => d
                    .quests
                    .last_mut()
                    .unwrap()
                    .goals
                    .last_mut()
                    .unwrap()
                    .points
                    .entry(f[1].into())
                    .or_default()
                    .push(xy(&f, 2)),
                _ => (),
            }
        }
        for f in lines(include_str!("../assets/maps/loot.txt")) {
            d.spots.entry(f[0].into()).or_default().push(Spot {
                p: xy(&f, 1),
                name: f[4].into(),
                kind: f[3].into(),
                key: f[5].into(),
                extra: String::new(),
                groups: vec![],
            });
        }
        for f in lines(include_str!("../assets/maps/briefing.txt")) {
            match f[0] {
                "P" => d.supplies.push(f),
                "D" => {
                    let list = d.spots.entry(f[1].into()).or_default();
                    if !list
                        .iter()
                        .any(|s| s.key == f[4] && dist(s.p, xy(&f, 2)) < 1.)
                    {
                        list.push(Spot {
                            p: xy(&f, 2),
                            name: "Запертое помещение".into(),
                            kind: "lock".into(),
                            key: f[4].into(),
                            extra: String::new(),
                            groups: vec![],
                        })
                    }
                }
                "L" => {
                    for s in d
                        .spots
                        .entry(f[1].into())
                        .or_default()
                        .iter_mut()
                        .filter(|s| s.kind == "lock" && dist(s.p, xy(&f, 2)) < 2.)
                    {
                        s.extra = f[4..]
                            .iter()
                            .filter(|s| !s.is_empty())
                            .copied()
                            .collect::<Vec<_>>()
                            .join(" · ")
                    }
                }
                _ => (),
            }
        }
        for f in lines(include_str!("../assets/maps/exits.txt")) {
            let start = f[0] == "S";
            d.spots.entry(f[1].into()).or_default().push(Spot {
                p: xy(&f, 2),
                name: if start { f[4] } else { f[6] }.into(),
                kind: if start { "spawn" } else { f[4] }.into(),
                key: String::new(),
                extra: f.get(7).unwrap_or(&"").to_string(),
                groups: if start {
                    vec![]
                } else {
                    f[5].split(',').map(String::from).collect()
                },
            });
        }
        d.floors = lines(include_str!("../assets/floors/floors.txt")).collect();
        d.zones = lines(include_str!("../assets/floors/zones.txt")).collect();
        d
    }
    pub fn map(&self, id: &str) -> Option<&Map> {
        self.maps.iter().find(|m| m.id == id)
    }
    pub fn terrain(&mut self, id: &str, w: usize, h: usize, cells: &str) -> Option<Vec<Vec<Pt>>> {
        let map = self.map(id)?;
        let grid = crate::roads::Grid::new(map, w, h, cells)?;
        let spots = &self.spots[id];
        let starts: Vec<_> = spots
            .iter()
            .filter(|s| s.kind == "spawn")
            .map(|s| s.p)
            .collect();
        let mut hubs = vec![];
        let center = map.bounds;
        let span = (center[2] - center[0])
            .abs()
            .min((center[3] - center[1]).abs());
        // Use groups of quest locations and locked rooms, rather than actual player locations.
        let mut sites: Vec<_> = self
            .quests
            .iter()
            .flat_map(|q| &q.goals)
            .filter_map(|g| g.points.get(id))
            .flatten()
            .copied()
            .collect();
        sites.extend(spots.iter().filter(|s| s.kind == "lock").map(|s| s.p));
        let mut density: Vec<_> = sites
            .iter()
            .map(|&p| {
                (
                    sites.iter().filter(|&&q| dist(p, q) < span * 0.075).count(),
                    p,
                )
            })
            .collect();
        density.sort_by_key(|s| std::cmp::Reverse(s.0));
        for (_, p) in density {
            if hubs.iter().all(|&q| dist(q, p) > span * 0.24) {
                hubs.push(p);
            }
            if hubs.len() == 6 {
                break;
            }
        }
        let paths = grid.directions(map, &starts, &hubs);
        self.grid = Some(grid);
        Some(paths)
    }
    pub fn layers(&self, id: &str, fix: &Fix) -> Vec<&str> {
        self.zones
            .iter()
            .filter(|f| {
                f[0] == id
                    && fix.y >= num(f[2])
                    && fix.y < num(f[3])
                    && (f.len() < 8
                        || (fix.p[0] >= num(f[4]).min(num(f[5]))
                            && fix.p[0] <= num(f[4]).max(num(f[5]))
                            && fix.p[1] >= num(f[6]).min(num(f[7]))
                            && fix.p[1] <= num(f[6]).max(num(f[7]))))
            })
            .map(|f| f[1])
            .collect()
    }
}
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Request {
    pub map: String,
    roads: bool,
    active: HashSet<String>,
    done: HashSet<String>,
    checked: HashSet<String>,
    rooms: HashSet<String>,
    visited: HashSet<String>,
    pub start: Option<Pt>,
    pub origin: Option<Pt>,
    side: String,
    exit: String,
}
#[derive(Serialize, Default)]
struct Goal {
    id: String,
    name: String,
    text: String,
    points: Vec<Pt>,
    kind: String,
    p: Option<Pt>,
    leg: f64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    path: Vec<Pt>,
    needs: Vec<String>,
}
#[derive(Serialize, Default)]
struct Supply {
    id: String,
    kind: String,
    name: String,
    count: u32,
    from: Vec<String>,
}
fn add(
    items: &mut BTreeMap<String, Supply>,
    map: &str,
    kind: &str,
    name: &str,
    count: u32,
    from: &str,
) -> String {
    let id = format!("{map}/{kind}/{name}");
    let s = items.entry(id.clone()).or_insert_with(|| Supply {
        id: id.clone(),
        kind: kind.into(),
        name: name.into(),
        ..Default::default()
    });
    s.count = if matches!(kind, "key" | "gear") {
        1
    } else {
        s.count + count
    };
    if !s.from.iter().any(|x| x == from) {
        s.from.push(from.into())
    }
    id
}

impl Catalog {
    pub fn plan(&self, r: &Request) -> Value {
        let Some(map) = self.map(&r.map) else {
            return Value::Null;
        };
        let spots = &self.spots[&r.map];
        let spawn = r.start.and_then(|p| {
            spots
                .iter()
                .filter(|s| s.kind == "spawn")
                .min_by(|a, b| dist(a.p, p).total_cmp(&dist(b.p, p)))
        });
        let mut pool = vec![];
        let mut free = vec![];
        let mut targets = vec![];
        let mut items = BTreeMap::new();
        let mut ranks: BTreeMap<&str, [usize; 4]> = BTreeMap::new();
        let mut keys: HashMap<&str, Vec<&str>> = HashMap::new();
        for row in &self.supplies {
            if row[3] == r.map && row[4] == "key" {
                if let Some(q) = self.quests.iter().find(|q| q.id == row[1]) {
                    keys.entry(row[6]).or_default().push(&q.name)
                }
            }
        }
        for q in &self.quests {
            if !r.active.contains(&q.id) || r.done.contains(&q.id) {
                continue;
            }
            let mut used = HashSet::new();
            for (i, g) in q.goals.iter().enumerate() {
                if r.checked.contains(&g.id) {
                    continue;
                }
                for m in &self.maps {
                    if !g.maps.contains(&m.id) && !g.points.contains_key(&m.id) {
                        continue;
                    }
                    let scores = ranks.entry(&m.id).or_default();
                    if used.insert(&m.id) {
                        scores[0] += 1
                    }
                    scores[1] += (!g.text.starts_with("(Необязательно)")) as usize;
                    scores[2] += g.points.contains_key(&m.id) as usize;
                    scores[3] += (g.maps.len() <= 1) as usize;
                }
                let index = i.to_string();
                let mut needs = vec![];
                for f in self
                    .supplies
                    .iter()
                    .filter(|f| f[1] == q.id && f[2] == index && (f[3] == r.map || f[3] == "*"))
                {
                    needs.push(add(
                        &mut items,
                        &r.map,
                        f[4],
                        f[6],
                        f[5].parse().unwrap_or(1),
                        &q.name,
                    ));
                }
                if !used.contains(&r.map) && needs.is_empty() {
                    continue;
                }
                let points = g.points.get(&r.map).cloned().unwrap_or_default();
                if points.is_empty() && !g.maps.contains(&r.map) && needs.is_empty() {
                    continue;
                }
                let goal = Goal {
                    id: g.id.clone(),
                    name: q.name.clone(),
                    text: g.text.clone(),
                    kind: g.kind.clone(),
                    points,
                    needs,
                    ..Default::default()
                };
                if goal.points.is_empty() {
                    free.push(goal)
                } else if goal.kind == "exit" {
                    targets.push(goal)
                } else {
                    pool.push(goal)
                }
            }
            if used.contains(&r.map) {
                for f in self
                    .supplies
                    .iter()
                    .filter(|f| f[1] == q.id && f[2] == "-1" && f[3] == r.map)
                {
                    add(&mut items, &r.map, f[4], f[6], 1, &q.name);
                }
            }
        }
        let mut exits = vec![];
        for (i, s) in spots.iter().enumerate() {
            let id = format!("{}/{}", r.map, i);
            if s.kind == "lock" && r.rooms.contains(&id) && !r.visited.contains(&id) {
                let key = add(&mut items, &r.map, "key", &s.key, 1, &s.name);
                pool.push(Goal {
                    id,
                    name: s.name.clone(),
                    text: s.key.clone(),
                    kind: "room".into(),
                    points: vec![s.p],
                    needs: vec![key],
                    ..Default::default()
                })
            }
            let valid = match r.side.as_str() {
                "scav" => matches!(s.kind.as_str(), "shared" | "scav"),
                "none" => false,
                _ => {
                    matches!(s.kind.as_str(), "shared" | "pmc")
                        && spawn.is_some_and(|p| s.groups.contains(&p.name))
                }
            };
            if valid && map.pos(s.p).iter().all(|n| (0.0..=1.0).contains(n)) {
                exits.push(s)
            }
        }
        let mut order = vec![];
        let mut length = 0.;
        let mut cursor = r.origin.or(r.start);
        if let Some(mut p) = cursor {
            while !pool.is_empty() {
                let (idx, at) = pool
                    .iter()
                    .enumerate()
                    .flat_map(|(i, s)| s.points.iter().map(move |&a| (i, a)))
                    .min_by(|a, b| dist(p, a.1).total_cmp(&dist(p, b.1)))
                    .unwrap();
                let mut g = pool.remove(idx);
                g.p = Some(at);
                p = at;
                order.push(g)
            }
            let preferred = |s: &&Spot| {
                targets
                    .iter()
                    .any(|g| g.points.iter().any(|&a| dist(a, s.p) < 12.))
            };
            if let Some(s) = exits.iter().min_by_key(|s| {
                (
                    s.name != r.exit,
                    !preferred(s),
                    !s.extra.is_empty(),
                    (dist(p, s.p) * 100.) as u64,
                )
            }) {
                let mut text = s.extra.clone();
                targets.retain(|g| {
                    if g.points.iter().any(|&a| dist(a, s.p) < 12.) {
                        text = format!("{} {}", g.name, text);
                        false
                    } else {
                        true
                    }
                });
                order.push(Goal {
                    id: "exit".into(),
                    kind: "exit".into(),
                    name: s.name.clone(),
                    text,
                    p: Some(s.p),
                    ..Default::default()
                });
            }
            // Shorten crossing legs without moving the final extraction.
            let n = order.len();
            if n > 2 && n <= 140 {
                for _ in 0..3 {
                    for i in 0..n - 2 {
                        for j in i + 1..n - 1 {
                            let a = if i == 0 {
                                cursor.unwrap()
                            } else {
                                order[i - 1].p.unwrap()
                            };
                            let (b, c, d) = (
                                order[i].p.unwrap(),
                                order[j].p.unwrap(),
                                order[j + 1].p.unwrap(),
                            );
                            if dist(a, c) + dist(b, d) + 0.01 < dist(a, b) + dist(c, d) {
                                order[i..=j].reverse()
                            }
                        }
                    }
                }
            }
            let grid = self.grid.as_ref().filter(|g| r.roads && g.id == r.map);
            for g in &mut order {
                let (from, to) = (cursor.unwrap(), g.p.unwrap());
                if let Some(grid) = grid {
                    g.path = grid.route(map, from, to);
                }
                // Include the unverified straight connectors in the distance estimate.
                let mut last = from;
                for &point in &g.path {
                    g.leg += dist(last, point);
                    last = point;
                }
                g.leg += dist(last, to);
                length += g.leg;
                cursor = g.p;
            }
        } else {
            order = pool;
            order.append(&mut targets)
        }
        free.append(&mut targets);
        let mut ranked: Vec<_> = ranks.into_iter().collect();
        ranked.sort_by(|a, b| b.1.cmp(&a.1));
        json!({"order":order,"free":free,"length":length,"items":items,"exits":exits,"group":spawn.map(|s|&s.name),"rank":ranked,"keys":keys})
    }
}

pub fn economy() -> Value {
    let mut items = vec![];
    let mut projects: BTreeMap<&str, Value> = BTreeMap::new();
    let mut index = HashMap::new();
    let mut spots: HashMap<&str, HashMap<&str, Vec<Pt>>> = HashMap::new();
    for line in include_str!("../assets/maps/loose.tsv").lines() {
        let f: Vec<_> = line.split('\t').collect();
        if f[0] == "I" {
            index.insert(f[1], f[4]);
            continue;
        }
        for id in f[4].split(',') {
            if let Some(key) = index.get(id) {
                spots
                    .entry(key)
                    .or_default()
                    .entry(f[0])
                    .or_default()
                    .push([num(f[1]), num(f[3])])
            }
        }
    }
    for line in include_str!("../assets/maps/economy.tsv").lines() {
        let f: Vec<_> = line.split('\t').collect();
        if f[0] == "I" {
            items.push(json!({"id":f[1],"name":f[2],"short":f[3],"slug":f[4],"slots":num(f[5])*num(f[6]),"price":num(f[7]),"scan":f[8],"avg":num(f[9])}));
        } else if matches!(f[0], "Q" | "H") {
            let pr = projects.entry(f[1]).or_insert_with(
                || json!({"id":f[1],"kind":f[0],"name":f[2],"level":f[3],"parts":[]}),
            );
            pr["parts"].as_array_mut().unwrap().push(json!({"id":f[4],"qty":num(f[5]),"fir":f[6]=="1","options":f[7].split(',').collect::<Vec<_>>(),"note":f[8]}));
        }
    }
    json!({"items":items,"projects":projects,"spots":spots})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn screenshot() {
        let f = parse(
            "2026-12-17[12-05-01]_1.4, -5, 6_0, 0.707, 0, 0.707_1 (2).PNG",
            123,
        )
        .unwrap();
        assert_eq!(f.p, [1.4, 6.]);
        assert_eq!(f.y, -5.);
        assert!((f.h.unwrap() - std::f64::consts::FRAC_PI_2).abs() < 0.001);
        assert!(parse("2026-12-17_12-20-45_1, 2, 3.PNG", 3).is_some());
        assert!(parse("picture.png", 0).is_none());
        assert!(parse("2026-12-17[12-05-01]_1,2,3.png.bak", 0).is_none());
    }
    #[test]
    fn catalog_and_rotation() {
        let d = Catalog::load();
        assert_eq!(
            (d.maps.len(), d.quests.len(), d.floors.len()),
            (10, 506, 24)
        );
        assert_eq!(d.quests.iter().map(|q| q.goals.len()).sum::<usize>(), 1424);
        for m in &d.maps {
            let [x, z, r, b] = m.bounds;
            assert_eq!(m.pos([x, z]), if m.rot == 90 { [1., 0.] } else { [0., 0.] });
            assert_eq!(m.pos([r, b]), if m.rot == 90 { [0., 1.] } else { [1., 1.] });
            let plan = d.plan(&Request {
                map: m.id.clone(),
                ..Default::default()
            });
            assert_eq!(plan["order"], json!([]));
        }
    }
    #[test]
    fn plan() {
        let d = Catalog::load();
        let a = "5a27b75b86f7742e97191958";
        let b = "5c0d4c12d09282029f539173";
        let mut r: Request =
            serde_json::from_value(json!({"map":"shoreline","active":[a,b],"start":[-330,380]}))
                .unwrap();
        let out = d.plan(&r);
        assert!(out["length"].as_f64().unwrap() > 0.);
        assert_eq!(out["items"].as_object().unwrap().len(), 4);
        assert!(out["items"]["shoreline/gear/Бронежилет MF-UNTAR"].is_object());
        assert!(out["items"]["shoreline/plant/Бронежилет MF-UNTAR"].is_object());
        assert!(out["exits"]
            .as_array()
            .unwrap()
            .iter()
            .all(|e| e["groups"].as_array().unwrap().contains(&out["group"])));
        r.checked.insert(format!("{a}:1"));
        assert_eq!(d.plan(&r)["items"].as_object().unwrap().len(), 3);
        r.done.insert(a.to_string());
        assert_eq!(d.plan(&r)["items"].as_object().unwrap().len(), 2);
        r.map = "woods".into();
        r.active = HashSet::from(["63966fe7ea74a47c2d3fc0e6".into()]);
        assert_eq!(
            d.plan(&r)["items"]["woods/plant/Документы компании TerraGroup"]["count"],
            2
        )
    }
    #[test]
    fn all_goals() {
        let d = Catalog::load();
        for m in &d.maps {
            let r = Request {
                map: m.id.clone(),
                active: d.quests.iter().map(|q| q.id.clone()).collect(),
                ..Default::default()
            };
            let p = d.plan(&r);
            for g in p["order"].as_array().unwrap() {
                assert!(!g["points"].as_array().unwrap().is_empty())
            }
        }
    }
    #[test]
    fn market() {
        let e = economy();
        assert_eq!(e["items"].as_array().unwrap().len(), 5462);
        let ids: HashSet<_> = e["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|x| x["id"].as_str())
            .collect();
        for p in e["projects"].as_object().unwrap().values() {
            for part in p["parts"].as_array().unwrap() {
                assert!(part["options"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|x| ids.contains(x.as_str().unwrap())))
            }
        }
        assert!(e["spots"]["57347ca924597744596b4e71"].is_object());
    }
}
